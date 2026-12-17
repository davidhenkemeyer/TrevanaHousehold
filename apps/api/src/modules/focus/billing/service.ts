/**
 * Selling Trevana Focus's plans, and keeping each person's plan in step with
 * Stripe. The only writer of FocusSubscription rows.
 *
 * Each person is one Stripe customer (FocusProfile.billingCustomerId, made at
 * their first checkout). Buying happens on Stripe's own pages (Checkout, the
 * billing portal); changing plan happens here (changePlan), so the portal
 * never lists products.
 *
 * Status sync: Stripe's webhook (new, renewed, changed, cancelled, failed
 * payments) and the person coming back from Checkout both run
 * syncFocusSubscription, which asks Stripe and stores the answer. A
 * webhook's body only says *which* customer to look up.
 *
 * Gifts (gift codes, `focus:grant`) live in the same row (giftTier,
 * giftEndsAt) and are never touched by a sync; the best running plan counts.
 */
import type { FocusChoosePlanBody, FocusPlanDto, FocusPrices } from "@trevana/focus-contracts";
import {
  FOCUS_PLAN_TIERS,
  type FocusPlanTier,
  MAX_FOCUS_GIFT_DAYS,
  MAX_FOCUS_GIFT_USES,
  focusGiftAfterRedeeming,
  planForPrice,
} from "@trevana/focus-domain";
import type { Deps } from "../../../deps.js";
import { AppError, badRequest, conflict, isUniqueViolation, notFound } from "../../../errors.js";
import type { FocusProfile } from "../../../generated/prisma/client.js";
import { reportError } from "../../../lib/errorTracking.js";
import { displayGiftCode, newGiftCode } from "../../../lib/giftCodes.js";
import { sha256 } from "../../../lib/secrets.js";
import { focusPlanDto } from "../plans.js";
import { requireProfile } from "../profile.js";

type BillingDeps = Pick<Deps, "db" | "now" | "focusBilling" | "config">;

function notConfigured(): AppError {
  return new AppError(503, "BILLING_NOT_CONFIGURED", "Plans aren't for sale on this server yet.");
}

const planUrl = (deps: Pick<Deps, "config">) => `${deps.config.focusAppUrl}/plan`;

/** Asks Stripe for the person's subscription and stores it (gifts untouched). False without a customer. */
export async function syncFocusSubscription(deps: BillingDeps, userId: string): Promise<boolean> {
  const profile = await deps.db.focusProfile.findUnique({
    where: { userId },
    select: { billingCustomerId: true },
  });
  if (!profile?.billingCustomerId) return false;
  const sub = await deps.focusBilling.subscription(profile.billingCustomerId);
  const plan = sub ? planForPrice(sub.productId, deps.focusBilling.priceIds) : null;
  if (sub && !plan) {
    // A price that isn't one of Focus's six (an old price, or a mix-up in
    // Stripe): no plan, and the owner hears about it. No personal data.
    reportError(new Error("A Focus subscription has a price that isn't configured"), {
      job: "focus-billing-sync",
    });
  }
  const data = {
    tier: plan?.tier ?? null,
    priceId: sub?.productId ?? null,
    interval: plan?.interval ?? null,
    expiresAt: sub?.expiresAt ?? null,
    willRenew: sub?.willRenew ?? false,
    checkedAt: deps.now(),
  };
  await deps.db.focusSubscription.upsert({
    where: { userId },
    create: { userId, ...data },
    update: data,
  });
  return true;
}

export async function prices(deps: BillingDeps): Promise<FocusPrices> {
  const all = await deps.focusBilling.prices();
  const strip = (p: { amount: number; currency: string } | null) =>
    p ? { amount: p.amount, currency: p.currency } : null;
  const result = {} as FocusPrices["prices"];
  for (const tier of FOCUS_PLAN_TIERS) {
    result[tier] = { month: strip(all[tier].month), year: strip(all[tier].year) };
  }
  return { available: deps.focusBilling.configured, prices: result };
}

/** The person's Stripe customer, made on first use (a race can't make two). */
async function customerFor(deps: BillingDeps, profile: FocusProfile): Promise<string> {
  if (profile.billingCustomerId) return profile.billingCustomerId;
  const user = await deps.db.user.findUniqueOrThrow({
    where: { id: profile.userId },
    select: { email: true, displayName: true },
  });
  const created = await deps.focusBilling.createCustomer({
    userId: profile.userId,
    name: user.displayName,
    email: user.email,
  });
  // Only the first writer wins; a parallel request uses the stored one.
  await deps.db.focusProfile.updateMany({
    where: { userId: profile.userId, billingCustomerId: null },
    data: { billingCustomerId: created },
  });
  const stored = await deps.db.focusProfile.findUniqueOrThrow({
    where: { userId: profile.userId },
    select: { billingCustomerId: true },
  });
  return stored.billingCustomerId ?? created;
}

async function hasLiveStripePlan(deps: BillingDeps, userId: string): Promise<boolean> {
  const row = await deps.db.focusSubscription.findUnique({ where: { userId } });
  return Boolean(row?.tier && row.expiresAt && row.expiresAt > deps.now());
}

/** A Stripe Checkout page for a plan. Someone already paying changes plan instead. */
export async function startCheckout(
  deps: BillingDeps,
  userId: string,
  body: FocusChoosePlanBody,
): Promise<{ url: string }> {
  const profile = await requireProfile(deps, userId);
  if (!deps.focusBilling.configured) throw notConfigured();
  if (await hasLiveStripePlan(deps, userId)) {
    throw conflict("ALREADY_SUBSCRIBED", "You already have a plan. Switch plans instead.");
  }
  const customerId = await customerFor(deps, profile);
  const url = await deps.focusBilling.createCheckout({
    customerId,
    userId,
    priceId: deps.focusBilling.priceIds[body.tier][body.interval],
    successUrl: `${planUrl(deps)}?checkout=done`,
    cancelUrl: planUrl(deps),
  });
  return { url };
}

/**
 * Switches a paying person to another plan or interval. Stripe charges (or
 * credits) the difference now; choosing a plan after cancelling un-cancels it.
 */
export async function changePlan(
  deps: BillingDeps,
  userId: string,
  body: FocusChoosePlanBody,
): Promise<FocusPlanDto> {
  const profile = await requireProfile(deps, userId);
  if (!deps.focusBilling.configured) throw notConfigured();
  const priceId = deps.focusBilling.priceIds[body.tier][body.interval];
  const changed = profile.billingCustomerId
    ? await deps.focusBilling.changePrice(profile.billingCustomerId, priceId)
    : false;
  if (!changed)
    throw notFound("NO_SUBSCRIPTION", "You don't have a paid plan to change. Choose one instead.");
  await syncFocusSubscription(deps, userId);
  return focusPlanDto(deps.db, profile, deps.now());
}

/** Stripe's billing portal: the card, invoices, cancelling. */
export async function openPortal(deps: BillingDeps, userId: string): Promise<{ url: string }> {
  const profile = await requireProfile(deps, userId);
  if (!deps.focusBilling.configured) throw notConfigured();
  if (!profile.billingCustomerId) {
    throw notFound("NO_SUBSCRIPTION", "You haven't bought a plan yet.");
  }
  const url = await deps.focusBilling.createPortal({
    customerId: profile.billingCustomerId,
    returnUrl: `${planUrl(deps)}?checkout=done`,
  });
  return { url };
}

/** Back from Checkout or the portal: confirm with Stripe now (the webhook may lag). */
export async function refreshPlan(deps: BillingDeps, userId: string): Promise<FocusPlanDto> {
  const profile = await requireProfile(deps, userId);
  if (deps.focusBilling.configured) await syncFocusSubscription(deps, userId);
  return focusPlanDto(deps.db, profile, deps.now());
}

/** One webhook delivery: verify it, then re-read whoever it's about (others are Family's). */
export async function handleWebhook(
  deps: BillingDeps,
  rawBody: string,
  signature: string | undefined,
): Promise<{ synced: number }> {
  if (!deps.focusBilling.configured) throw notConfigured();
  let customerId: string | null;
  try {
    customerId = deps.focusBilling.readWebhook(rawBody, signature ?? "").customerId;
  } catch {
    throw badRequest("INVALID_SIGNATURE", "Not a request from Stripe.");
  }
  if (!customerId) return { synced: 0 };
  const profile = await deps.db.focusProfile.findUnique({
    where: { billingCustomerId: customerId },
    select: { userId: true },
  });
  if (!profile) return { synced: 0 };
  return { synced: (await syncFocusSubscription(deps, profile.userId)) ? 1 : 0 };
}

// ---------------------------------------------------------------------------
// Gifts

/** A gift of a plan until a date (support, friends), from `pnpm focus:grant`. Replaces any running gift. */
export async function grantFocus(
  deps: Pick<Deps, "db" | "now">,
  userId: string,
  tier: FocusPlanTier,
  until: Date,
): Promise<void> {
  const data = { giftTier: tier, giftEndsAt: until, checkedAt: deps.now() };
  await deps.db.focusSubscription.upsert({
    where: { userId },
    create: { userId, ...data },
    update: data,
  });
}

/** Makes a gift code (`pnpm focus:gift-code`). Returns it as XXXX-XXXX-XXXX; it's never shown again. */
export async function createFocusGiftCode(
  deps: Pick<Deps, "db" | "now">,
  input: { tier: FocusPlanTier; days: number; uses: number; expiresAt: Date | null; note: string },
): Promise<string> {
  if (!Number.isInteger(input.days) || input.days < 1 || input.days > MAX_FOCUS_GIFT_DAYS) {
    throw new Error(`days must be a whole number from 1 to ${MAX_FOCUS_GIFT_DAYS}`);
  }
  if (!Number.isInteger(input.uses) || input.uses < 1 || input.uses > MAX_FOCUS_GIFT_USES) {
    throw new Error(`uses must be a whole number from 1 to ${MAX_FOCUS_GIFT_USES}`);
  }
  const code = newGiftCode();
  await deps.db.focusGiftCode.create({
    data: {
      codeHash: sha256(code),
      note: input.note,
      tier: input.tier,
      days: input.days,
      maxUses: input.uses,
      expiresAt: input.expiresAt,
      createdAt: deps.now(),
    },
  });
  return displayGiftCode(code);
}

/** The person enters a gift code on the plan page. Returns their new plan. Works without Stripe. */
export async function redeemFocusGiftCode(
  deps: Pick<Deps, "db" | "now">,
  userId: string,
  code: string,
): Promise<FocusPlanDto> {
  const profile = await requireProfile(deps, userId);
  const now = deps.now();
  const gift = await deps.db.focusGiftCode.findUnique({ where: { codeHash: sha256(code) } });
  if (!gift)
    throw badRequest("INVALID_GIFT_CODE", "That code doesn't work. Check it and try again.");
  if (gift.expiresAt && gift.expiresAt <= now) {
    throw badRequest("GIFT_CODE_EXPIRED", "That code has expired.");
  }
  const alreadyUsed = () => conflict("GIFT_ALREADY_USED", "You've already used this code.");
  // Checked first so a person's own second try doesn't read as "used up";
  // the unique index below still settles a race.
  if (
    await deps.db.focusGiftRedemption.findUnique({
      where: { codeId_userId: { codeId: gift.id, userId } },
    })
  ) {
    throw alreadyUsed();
  }
  try {
    await deps.db.$transaction(async (tx) => {
      // Claim one use; a parallel redemption of the last use can't also win.
      const claimed = await tx.focusGiftCode.updateMany({
        where: { id: gift.id, uses: { lt: gift.maxUses } },
        data: { uses: { increment: 1 } },
      });
      if (claimed.count === 0) throw badRequest("GIFT_CODE_USED_UP", "That code has been used up.");
      await tx.focusGiftRedemption.create({ data: { codeId: gift.id, userId, redeemedAt: now } });
      const row = await tx.focusSubscription.findUnique({ where: { userId } });
      const next = focusGiftAfterRedeeming(
        {
          gift:
            row?.giftTier && row.giftEndsAt ? { tier: row.giftTier, endsAt: row.giftEndsAt } : null,
          trialEndsAt: profile.trialEndsAt,
        },
        { tier: gift.tier, days: gift.days },
        now,
      );
      const data = { giftTier: next.tier, giftEndsAt: next.endsAt, checkedAt: now };
      await tx.focusSubscription.upsert({
        where: { userId },
        create: { userId, ...data },
        update: data,
      });
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw alreadyUsed();
    throw error;
  }
  return focusPlanDto(deps.db, profile, now);
}
