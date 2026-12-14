/**
 * Trevana Focus's plans (decided December 2026; docs/trevana-focus.md):
 *
 *   Basic   1 active goal    $3.99 a month or $29.99 a year
 *   Silver  3 active goals   $6.99 a month or $54.99 a year, adds texts
 *   Gold    5 active goals   $9.99 a month or $79.99 a year, adds connected accounts
 *
 * Every plan has the full AI coach. New people get a 30-day Gold trial with no
 * card. There's no free plan after the trial: goals then pause (nothing is
 * deleted) until the person picks a plan. Paused, finished, and archived
 * goals never count toward a limit.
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

export const FOCUS_TRIAL_DAYS = 30;
export const FOCUS_TRIAL_TIER: FocusPlanTier = "GOLD";

/** List prices in US cents, for the app's plan page. Checkout uses Stripe's prices. */
export const FOCUS_LIST_PRICES: Record<FocusPlanTier, { monthly: number; yearly: number }> = {
  BASIC: { monthly: 399, yearly: 2999 },
  SILVER: { monthly: 699, yearly: 5499 },
  GOLD: { monthly: 999, yearly: 7999 },
};

export interface FocusPlanFacts {
  trialEndsAt: Date | null;
  /** A paid plan (or a gift), once billing exists. */
  subscription: { tier: FocusPlanTier; endsAt: Date | null } | null;
}

export interface FocusPlan {
  /** Null once the trial is over without a plan: goals pause until one is chosen. */
  tier: FocusPlanTier | null;
  reason: "TRIAL" | "SUBSCRIPTION" | null;
  endsAt: Date | null;
  maxActiveGoals: number;
  features: Record<FocusFeature, boolean>;
}

/** The person's plan right now. A subscription wins over the trial. */
export function focusPlanFor(facts: FocusPlanFacts, now: Date): FocusPlan {
  const sub = facts.subscription;
  if (sub && (sub.endsAt === null || sub.endsAt > now))
    return planOf(sub.tier, "SUBSCRIPTION", sub.endsAt);
  if (facts.trialEndsAt && facts.trialEndsAt > now)
    return planOf(FOCUS_TRIAL_TIER, "TRIAL", facts.trialEndsAt);
  return {
    tier: null,
    reason: null,
    endsAt: null,
    maxActiveGoals: 0,
    features: { texts: false, connectedAccounts: false },
  };
}

function planOf(
  tier: FocusPlanTier,
  reason: "TRIAL" | "SUBSCRIPTION",
  endsAt: Date | null,
): FocusPlan {
  const features = Object.fromEntries(
    FOCUS_FEATURES.map((f) => [f, FEATURES[tier].includes(f)]),
  ) as Record<FocusFeature, boolean>;
  return { tier, reason, endsAt, maxActiveGoals: FOCUS_GOAL_LIMITS[tier], features };
}

/** The end of a trial that starts now. */
export function focusTrialEndsAt(now: Date): Date {
  return new Date(now.getTime() + FOCUS_TRIAL_DAYS * 24 * 60 * 60 * 1000);
}
