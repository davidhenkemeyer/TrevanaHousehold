/**
 * Selling Pro with Stripe, and keeping each family's Pro status in step.
 *
 * Each family is one Stripe customer (Family.billingCustomerId), so a
 * subscription bought by any parent covers the family, and any parent can
 * manage it. Buying happens on Stripe's own pages (Checkout, the billing
 * portal); the API only makes those sessions.
 *
 * Status sync: Stripe's webhook (new, renewed, changed, cancelled, failed
 * payments) and the parent coming back from Checkout both run
 * syncSubscription, which asks Stripe for the customer's subscription and
 * stores it. A webhook's body only says *which* customer to look up, and its
 * signature is checked over the raw body.
 *
 * Gifts (PROMOTIONAL rows, `grant:pro`) are kept while they outlast whatever
 * Stripe says.
 */
import type { BillingPrices, Plan } from "@trevana/contracts";
import type { Deps } from "../../deps.js";
import { AppError, badRequest, conflict, notFound } from "../../errors.js";
import type { BillingInterval } from "../../lib/billing/types.js";
import { requireParent } from "../access.js";
import { planOf, planSelect, toPlanDto } from "../plans/service.js";

function notConfigured(): AppError {
  return new AppError(503, "BILLING_NOT_CONFIGURED", "Purchases aren't set up on this server yet.");
}

/** Asks Stripe for the family's subscription and stores it. False for unknown families. */
export async function syncSubscription(deps: Deps, familyId: string): Promise<boolean> {
  const family = await deps.db.family.findUnique({
    where: { id: familyId },
    select: { billingCustomerId: true, subscription: true },
  });
  if (!family?.billingCustomerId) return false;
  const sub = await deps.billing.subscription(family.billingCustomerId);
  const existing = family.subscription;
  // A gift that outlasts the Stripe subscription (or there's none) stays.
  if (
    existing?.store === "PROMOTIONAL" &&
    existing.expiresAt &&
    (!sub || existing.expiresAt > sub.expiresAt)
  ) {
    return true;
  }
  const data = {
    store: sub ? ("STRIPE" as const) : null,
    productId: sub?.productId ?? null,
    expiresAt: sub?.expiresAt ?? null,
    willRenew: sub?.willRenew ?? false,
    checkedAt: deps.now(),
  };
  await deps.db.subscription.upsert({
    where: { familyId },
    create: { familyId, ...data },
    update: data,
  });
  return true;
}

async function planFor(deps: Deps, familyId: string): Promise<Plan> {
  const row = await deps.db.family.findUniqueOrThrow({
    where: { id: familyId },
    select: planSelect,
  });
  return toPlanDto(row, deps.now());
}

/** After Checkout (or any time): re-read the family's status and return its plan. */
export async function refreshPlan(deps: Deps, userId: string, familyId: string): Promise<Plan> {
  await requireParent(deps.db, familyId, userId);
  if (!deps.billing.configured) throw notConfigured();
  await syncSubscription(deps, familyId);
  return planFor(deps, familyId);
}

export async function prices(deps: Deps): Promise<BillingPrices> {
  if (!deps.billing.configured) return { available: false, monthly: null, yearly: null };
  return { available: true, ...(await deps.billing.prices()) };
}

/** The family's Stripe customer, made on first use (a race can't make two). */
async function customerFor(deps: Deps, familyId: string, userId: string): Promise<string> {
  const family = await deps.db.family.findUniqueOrThrow({
    where: { id: familyId },
    select: { name: true, billingCustomerId: true },
  });
  if (family.billingCustomerId) return family.billingCustomerId;
  const user = await deps.db.user.findUnique({ where: { id: userId }, select: { email: true } });
  const created = await deps.billing.createCustomer({
    familyId,
    familyName: family.name,
    email: user?.email ?? null,
  });
  // Only the first writer wins; a parallel request uses the stored one.
  await deps.db.family.updateMany({
    where: { id: familyId, billingCustomerId: null },
    data: { billingCustomerId: created },
  });
  const stored = await deps.db.family.findUniqueOrThrow({
    where: { id: familyId },
    select: { billingCustomerId: true },
  });
  return stored.billingCustomerId ?? created;
}

/** A Stripe Checkout page for Pro, monthly or yearly. */
export async function startCheckout(
  deps: Deps,
  userId: string,
  familyId: string,
  interval: BillingInterval,
): Promise<{ url: string }> {
  await requireParent(deps.db, familyId, userId);
  if (!deps.billing.configured) throw notConfigured();
  const family = await deps.db.family.findUniqueOrThrow({
    where: { id: familyId },
    select: planSelect,
  });
  const plan = planOf(family, deps.now());
  if (plan.reason === "SUBSCRIPTION" && family.subscription?.store === "STRIPE") {
    throw conflict(
      "ALREADY_SUBSCRIBED",
      'Your family already has Pro. Use "Manage subscription" to change it.',
    );
  }
  const customerId = await customerFor(deps, familyId, userId);
  const back = `${deps.config.appUrl}/pro`;
  const url = await deps.billing.createCheckout({
    customerId,
    familyId,
    interval,
    successUrl: `${back}?checkout=done`,
    cancelUrl: back,
  });
  return { url };
}

/** Stripe's billing portal: change plan or card, see invoices, cancel. */
export async function openPortal(
  deps: Deps,
  userId: string,
  familyId: string,
): Promise<{ url: string }> {
  await requireParent(deps.db, familyId, userId);
  if (!deps.billing.configured) throw notConfigured();
  const family = await deps.db.family.findUniqueOrThrow({
    where: { id: familyId },
    select: { billingCustomerId: true },
  });
  if (!family.billingCustomerId) {
    throw notFound("NO_SUBSCRIPTION", "Your family hasn't subscribed yet.");
  }
  const url = await deps.billing.createPortal({
    customerId: family.billingCustomerId,
    returnUrl: `${deps.config.appUrl}/pro?checkout=done`,
  });
  return { url };
}

/** One webhook delivery: verify it, then re-read whichever family it's about. */
export async function handleWebhook(
  deps: Deps,
  rawBody: string,
  signature: string | undefined,
): Promise<{ synced: number }> {
  if (!deps.billing.configured) throw notConfigured();
  let customerId: string | null;
  try {
    customerId = deps.billing.readWebhook(rawBody, signature ?? "").customerId;
  } catch {
    throw badRequest("INVALID_SIGNATURE", "Not a request from Stripe.");
  }
  if (!customerId) return { synced: 0 };
  const family = await deps.db.family.findUnique({
    where: { billingCustomerId: customerId },
    select: { id: true },
  });
  if (!family) return { synced: 0 };
  return { synced: (await syncSubscription(deps, family.id)) ? 1 : 0 };
}

/** A gift of Pro until a date (support, friends and family), from `pnpm grant:pro`. */
export async function grantPro(
  deps: Pick<Deps, "db" | "now">,
  familyId: string,
  until: Date,
): Promise<void> {
  const data = {
    store: "PROMOTIONAL" as const,
    productId: null,
    expiresAt: until,
    willRenew: false,
    checkedAt: deps.now(),
  };
  await deps.db.subscription.upsert({
    where: { familyId },
    create: { familyId, ...data },
    update: data,
  });
}
