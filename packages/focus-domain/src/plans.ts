/**
 * Trevana Focus's plans (decided December 2026; docs/trevana-focus.md):
 *
 *   Basic   1 active goal    $3.99 a month or $29.99 a year
 *   Silver  3 active goals   $6.99 a month or $54.99 a year, adds texts
 *   Gold    5 active goals   $9.99 a month or $79.99 a year, adds connected accounts
 *
 * Every plan has the full AI coach, within a monthly allowance. New people get
 * a 30-day Gold trial with no card. There's no free plan after the trial.
 * Paused, finished, and archived goals never count toward a limit.
 *
 * Where a plan comes from: a Stripe subscription, a gift (gift codes,
 * `focus:grant`), or the trial; the best running one counts (focusPlanFor).
 * When the plan shrinks (it ends, or a smaller one), the newest goals over
 * the limit pause by themselves (livePlanGoals); nothing is deleted, and a
 * bigger plan brings them back.
 *
 * The API enforces this (modules/focus/plans.ts); the app only shows it.
 */
export const FOCUS_PLAN_TIERS = ["BASIC", "SILVER", "GOLD"] as const;
export type FocusPlanTier = (typeof FOCUS_PLAN_TIERS)[number];

export const FOCUS_FEATURES = ["texts", "connectedAccounts"] as const;
export type FocusFeature = (typeof FOCUS_FEATURES)[number];

export const FOCUS_GOAL_LIMITS: Record<FocusPlanTier, number> = { BASIC: 1, SILVER: 3, GOLD: 5 };

const FEATURES: Record<FocusPlanTier, readonly FocusFeature[]> = {
  BASIC: [],
  SILVER: ["texts"],
  GOLD: ["texts", "connectedAccounts"],
};

/**
 * What the AI coach may cost per person per calendar month (in their time
 * zone), in millionths of a US dollar, by plan. It keeps the plan's price
 * above its AI cost (docs/trevana-focus.md, "Plans"): past it, the coach
 * rests until the 1st; goals, check-ins, and the daily email keep working.
 * The trial is Gold, so it gets Gold's allowance. No plan, no coach.
 */
export const COACH_MONTHLY_ALLOWANCE_MICROS: Record<FocusPlanTier, number> = {
  BASIC: 2_500_000,
  SILVER: 5_000_000,
  GOLD: 8_000_000,
};

export const FOCUS_TRIAL_DAYS = 30;
export const FOCUS_TRIAL_TIER: FocusPlanTier = "GOLD";

/** List prices in US cents, for the app's plan page. Checkout uses Stripe's prices. */
export const FOCUS_LIST_PRICES: Record<FocusPlanTier, { monthly: number; yearly: number }> = {
  BASIC: { monthly: 399, yearly: 2999 },
  SILVER: { monthly: 699, yearly: 5499 },
  GOLD: { monthly: 999, yearly: 7999 },
};

export type FocusPlanReason = "SUBSCRIPTION" | "GIFT" | "TRIAL";

export interface FocusPlanFacts {
  trialEndsAt: Date | null;
  /** A paid plan (Stripe), running to `endsAt` (the end of the paid period). */
  subscription: { tier: FocusPlanTier; endsAt: Date | null } | null;
  /** A gift (a gift code or `focus:grant`), running to `endsAt`. */
  gift?: { tier: FocusPlanTier; endsAt: Date } | null;
}

export interface FocusPlan {
  /** Null once the trial is over without a plan: goals pause until one is chosen. */
  tier: FocusPlanTier | null;
  reason: FocusPlanReason | null;
  endsAt: Date | null;
  maxActiveGoals: number;
  /** The coach's monthly allowance (COACH_MONTHLY_ALLOWANCE_MICROS); 0 without a plan. */
  coachAllowanceMicros: number;
  features: Record<FocusFeature, boolean>;
}

const TIER_RANK: Record<FocusPlanTier, number> = { BASIC: 1, SILVER: 2, GOLD: 3 };

/** The bigger of two tiers (null counts as none). */
export function higherTier(a: FocusPlanTier | null, b: FocusPlanTier | null): FocusPlanTier | null {
  if (a === null) return b;
  if (b === null) return a;
  return TIER_RANK[b] > TIER_RANK[a] ? b : a;
}

/**
 * The person's plan right now: the best of what's running (a subscription,
 * a gift, the trial), so buying Basic during the Gold trial keeps Gold until
 * the trial ends. On a tie, a subscription beats a gift beats the trial.
 */
export function focusPlanFor(facts: FocusPlanFacts, now: Date): FocusPlan {
  const running: { tier: FocusPlanTier; reason: FocusPlanReason; endsAt: Date | null }[] = [];
  const sub = facts.subscription;
  if (sub && (sub.endsAt === null || sub.endsAt > now))
    running.push({ ...sub, reason: "SUBSCRIPTION" });
  if (facts.gift && facts.gift.endsAt > now) running.push({ ...facts.gift, reason: "GIFT" });
  if (facts.trialEndsAt && facts.trialEndsAt > now) {
    running.push({ tier: FOCUS_TRIAL_TIER, reason: "TRIAL", endsAt: facts.trialEndsAt });
  }
  const best = running.reduce<(typeof running)[number] | null>(
    (a, b) => (a === null || TIER_RANK[b.tier] > TIER_RANK[a.tier] ? b : a),
    null,
  );
  if (best) return planOf(best.tier, best.reason, best.endsAt);
  return {
    tier: null,
    reason: null,
    endsAt: null,
    maxActiveGoals: 0,
    coachAllowanceMicros: 0,
    features: { texts: false, connectedAccounts: false },
  };
}

function planOf(tier: FocusPlanTier, reason: FocusPlanReason, endsAt: Date | null): FocusPlan {
  const features = Object.fromEntries(
    FOCUS_FEATURES.map((f) => [f, FEATURES[tier].includes(f)]),
  ) as Record<FocusFeature, boolean>;
  return {
    tier,
    reason,
    endsAt,
    maxActiveGoals: FOCUS_GOAL_LIMITS[tier],
    coachAllowanceMicros: COACH_MONTHLY_ALLOWANCE_MICROS[tier],
    features,
  };
}

/** The end of a trial that starts now. */
export function focusTrialEndsAt(now: Date): Date {
  return new Date(now.getTime() + FOCUS_TRIAL_DAYS * 24 * 60 * 60 * 1000);
}

// ---------------------------------------------------------------------------
// Over the limit: the computed pause

/**
 * Which active goals the plan covers: the oldest `maxActiveGoals` by when
 * they were made. The rest are "paused by plan": off Today and the email,
 * no check-ins, but still ACTIVE in the database, so a bigger plan (or
 * pausing a covered goal yourself) brings them straight back. Nothing is
 * stored or rewritten. Returns the covered goals' ids.
 */
export function livePlanGoals(
  activeGoals: readonly { id: string; createdAt: Date }[],
  maxActiveGoals: number,
): Set<string> {
  const oldestFirst = [...activeGoals].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id),
  );
  return new Set(oldestFirst.slice(0, Math.max(0, maxActiveGoals)).map((g) => g.id));
}

// ---------------------------------------------------------------------------
// Prices and gifts

export const BILLING_INTERVALS = ["month", "year"] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

/** The Stripe price ids for each plan (from the server's config). */
export type FocusPriceIds = Record<FocusPlanTier, Record<BillingInterval, string>>;

/** Which plan and interval a Stripe price is, or null for a price that isn't one of Focus's. */
export function planForPrice(
  priceId: string | null,
  prices: FocusPriceIds,
): { tier: FocusPlanTier; interval: BillingInterval } | null {
  if (!priceId) return null;
  for (const tier of FOCUS_PLAN_TIERS) {
    for (const interval of BILLING_INTERVALS) {
      if (prices[tier][interval] === priceId) return { tier, interval };
    }
  }
  return null;
}

export const MAX_FOCUS_GIFT_DAYS = 3650;
export const MAX_FOCUS_GIFT_USES = 10_000;

/**
 * A redeemed gift code: its days start when the person's current gift or
 * trial ends (so none are wasted), and the gift's tier is the higher of the
 * code's and the running gift's.
 */
export function focusGiftAfterRedeeming(
  current: { gift: { tier: FocusPlanTier; endsAt: Date } | null; trialEndsAt: Date | null },
  code: { tier: FocusPlanTier; days: number },
  now: Date,
): { tier: FocusPlanTier; endsAt: Date } {
  const runningGift = current.gift && current.gift.endsAt > now ? current.gift : null;
  const ends = [runningGift?.endsAt, current.trialEndsAt, now].filter(
    (d): d is Date => d instanceof Date && d.getTime() >= now.getTime(),
  );
  const from = Math.max(...ends.map((d) => d.getTime()));
  return {
    tier: higherTier(runningGift?.tier ?? null, code.tier) ?? code.tier,
    endsAt: new Date(from + code.days * 24 * 60 * 60 * 1000),
  };
}
