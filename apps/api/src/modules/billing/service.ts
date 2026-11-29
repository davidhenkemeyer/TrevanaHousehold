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
import { randomInt } from "node:crypto";
import {
  type BillingPrices,
  GIFT_CODE_LENGTH,
  PAIRING_ALPHABET,
  type Plan,
} from "@trevana/contracts";
import { MAX_GIFT_DAYS, MAX_GIFT_USES, giftEndsAt } from "@trevana/domain";
import type { Deps } from "../../deps.js";
import { AppError, badRequest, conflict, isUniqueViolation, notFound } from "../../errors.js";
import { sha256 } from "../../lib/secrets.js";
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

// Gift codes: free Pro for a number of days.

const GIFT_ALPHABET = PAIRING_ALPHABET;

function newGiftCode(): string {
  let code = "";
  for (let i = 0; i < GIFT_CODE_LENGTH; i++) code += GIFT_ALPHABET[randomInt(GIFT_ALPHABET.length)];
  return code;
}

/** "ABCD2345EFGH" → "ABCD-2345-EFGH". */
const displayGiftCode = (code: string) => code.match(/.{1,4}/g)?.join("-") ?? code;

/** Makes a gift code (`pnpm gift:code`). Returns it as XXXX-XXXX-XXXX; it's never shown again. */
export async function createGiftCode(
  deps: Pick<Deps, "db" | "now">,
  input: { days: number; uses: number; expiresAt: Date | null; note: string },
): Promise<string> {
  if (!Number.isInteger(input.days) || input.days < 1 || input.days > MAX_GIFT_DAYS) {
    throw new Error(`days must be a whole number from 1 to ${MAX_GIFT_DAYS}`);
  }
  if (!Number.isInteger(input.uses) || input.uses < 1 || input.uses > MAX_GIFT_USES) {
    throw new Error(`uses must be a whole number from 1 to ${MAX_GIFT_USES}`);
  }
  const code = newGiftCode();
  await deps.db.giftCode.create({
    data: {
      codeHash: sha256(code),
      note: input.note,
      days: input.days,
      maxUses: input.uses,
      expiresAt: input.expiresAt,
      createdAt: deps.now(),
    },
  });
  return displayGiftCode(code);
}

/** A parent enters a gift code on the Pro screen. Returns the family's new plan. */
export async function redeemGiftCode(
  deps: Deps,
  userId: string,
  familyId: string,
  code: string,
): Promise<Plan> {
  await requireParent(deps.db, familyId, userId);
  const now = deps.now();
  const gift = await deps.db.giftCode.findUnique({ where: { codeHash: sha256(code) } });
  if (!gift)
    throw badRequest("INVALID_GIFT_CODE", "That code doesn't work. Check it and try again.");
  if (gift.expiresAt && gift.expiresAt <= now) {
    throw badRequest("GIFT_CODE_EXPIRED", "That code has expired.");
  }
  const family = await deps.db.family.findUniqueOrThrow({
    where: { id: familyId },
    select: planSelect,
  });
  if (planOf(family, now).reason === "SUBSCRIPTION" && family.subscription?.store === "STRIPE") {
    throw conflict(
      "ALREADY_SUBSCRIBED",
      "Your family already pays for Pro, so this code isn't needed. Thank you!",
    );
  }

  try {
    await deps.db.$transaction(async (tx) => {
      // Claim one use; a parallel redemption of the last use can't also win.
      const claimed = await tx.giftCode.updateMany({
        where: { id: gift.id, uses: { lt: gift.maxUses } },
        data: { uses: { increment: 1 } },
      });
      if (claimed.count === 0) throw badRequest("GIFT_CODE_USED_UP", "That code has been used up.");
      await tx.giftRedemption.create({
        data: { giftCodeId: gift.id, familyId, redeemedAt: now },
      });
      // Gift days add to time the family already has: a running gift, or the trial.
      const sub = await tx.subscription.findUnique({ where: { familyId } });
      const giftEnd = sub?.store === "PROMOTIONAL" ? sub.expiresAt : null;
      const ends = [giftEnd, family.trialEndsAt].filter((d): d is Date => d !== null);
      const running = ends.length > 0 ? new Date(Math.max(...ends.map((d) => d.getTime()))) : null;
      const data = {
        store: "PROMOTIONAL" as const,
        productId: null,
        expiresAt: giftEndsAt(running, now, gift.days),
        willRenew: false,
        checkedAt: now,
      };
      await tx.subscription.upsert({
        where: { familyId },
        create: { familyId, ...data },
        update: data,
      });
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw conflict("GIFT_ALREADY_USED", "Your family has already used this code.");
    }
    throw error;
  }
  return planFor(deps, familyId);
}
