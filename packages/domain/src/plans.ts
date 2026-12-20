/**
 * Basic vs Pro: what each plan includes, and which plan a family is on.
 *
 * Basic (free) is the core loop for a family of up to 2 parents and 2 kids:
 * scheduling, review, points, XP, levels, and streaks, 20 starter chores, and
 * 7 days of history. Pro adds more members, photo proof, real money, the
 * rewards catalog and job board, badges, the family goal, the full starter
 * list, daily texts, and full history. Every new family gets a 30-day Pro trial.
 *
 * Basic's terms are versioned (`BASIC_TERMS`): families made before December
 * 2026 keep the first, more generous Basic (3 kids, 30 days, badges, the full
 * starter list) for good. `Family.basicTerms` records which a family has.
 *
 * When Pro ends (trial over or subscription lapsed), nothing is deleted and
 * nobody is removed: Pro features pause. Chores keep running, photo-required
 * chores stop asking for photos, money stops accruing (balances stay and can
 * be paid out), no new job-board occurrences are planned, no new badges are
 * awarded (earned ones stay), and the family goal is hidden until Pro returns.
 * Pro settings can be turned off but not on.
 *
 * The API enforces all of this (`requirePro` in apps/api); the app only shows
 * the plan it's given. Prices aren't here: the stores set them per country.
 */
import type { Role } from "./status.js";

export const PLAN_TIERS = ["BASIC", "PRO"] as const;
export type PlanTier = (typeof PLAN_TIERS)[number];

export const PRO_FEATURES = [
  /** More members than Basic's limits. */
  "extraMembers",
  /** Photo proof on chores and reference photos. */
  "photos",
  /** Real-money allowance (points stay free). */
  "money",
  /** The points rewards catalog. */
  "catalog",
  /** Optional paid jobs anyone can claim. */
  "jobBoard",
  /** The shared family goal. */
  "familyGoal",
  /** The daily digest by text message (email stays free). */
  "textMessages",
  /** History older than Basic's window. */
  "fullHistory",
  /** New badges (earned ones always stay). */
  "badges",
  /** Every starter chore, not just the Basic 20. */
  "fullStarterList",
  /** This month's completion numbers and each person's monthly target (this week's are free). */
  "completionTargets",
] as const;
export type ProFeature = (typeof PRO_FEATURES)[number];

export interface PlanLimits {
  /** Null means no limit. */
  maxParents: number | null;
  maxKids: number | null;
  /** How far back history goes; null means all of it. */
  historyDays: number | null;
}

/** Versions of Basic. A family keeps the version it was made under. */
export const BASIC_TERMS_VERSIONS = [1, 2] as const;
export type BasicTermsVersion = (typeof BASIC_TERMS_VERSIONS)[number];
/** What new families get. */
export const CURRENT_BASIC_TERMS: BasicTermsVersion = 2;

export interface BasicTerms {
  limits: PlanLimits;
  /** Pro features this version of Basic includes anyway. */
  includes: ReadonlySet<ProFeature>;
}

export const BASIC_TERMS: Record<BasicTermsVersion, BasicTerms> = {
  /** The first Basic (until December 2026), kept by the families made under it. */
  1: {
    limits: { maxParents: 2, maxKids: 3, historyDays: 30 },
    includes: new Set<ProFeature>(["badges", "fullStarterList"]),
  },
  2: { limits: { maxParents: 2, maxKids: 2, historyDays: 7 }, includes: new Set<ProFeature>() },
};

/** Basic as new families get it, and Pro. For a family's own limits, use `limitsFor`. */
export const PLAN_LIMITS: Record<PlanTier, PlanLimits> = {
  BASIC: BASIC_TERMS[CURRENT_BASIC_TERMS].limits,
  PRO: { maxParents: null, maxKids: null, historyDays: null },
};

/** A stored terms number as a known version (unknown values get the current terms). */
export function basicTermsOf(stored: number): BasicTermsVersion {
  return (BASIC_TERMS_VERSIONS as readonly number[]).includes(stored)
    ? (stored as BasicTermsVersion)
    : CURRENT_BASIC_TERMS;
}

export const TRIAL_DAYS = 30;

/** What the API stores about a family's paid status. */
export interface PlanFacts {
  /** End of the free trial, set when the family is created. */
  trialEndsAt: Date | null;
  /** When the current paid period ends (from Stripe, or a gift). */
  proExpiresAt: Date | null;
  /** Which version of Basic the family has (`Family.basicTerms`); the current one if left out. */
  basicTerms?: number;
}

export interface EffectivePlan {
  tier: PlanTier;
  /** Why it's Pro, or null on Basic. */
  reason: "TRIAL" | "SUBSCRIPTION" | null;
  /** When Pro ends (the later of trial and subscription), or null on Basic. */
  endsAt: Date | null;
  /** True once a family's trial has run out (so the app stops offering it). */
  trialUsed: boolean;
  /** Which version of Basic applies when the family is on Basic. */
  basicTerms: BasicTermsVersion;
}

/** What the plan checks need: the tier, and the family's Basic terms (current if left out). */
export type PlanLike = Pick<EffectivePlan, "tier"> & { basicTerms?: BasicTermsVersion };

export function effectivePlan(facts: PlanFacts, now: Date): EffectivePlan {
  const t = now.getTime();
  const paid = facts.proExpiresAt !== null && facts.proExpiresAt.getTime() > t;
  const trial = facts.trialEndsAt !== null && facts.trialEndsAt.getTime() > t;
  const trialUsed = facts.trialEndsAt !== null && !trial;
  const basicTerms = basicTermsOf(facts.basicTerms ?? CURRENT_BASIC_TERMS);
  if (paid) {
    const endsAt =
      trial && facts.trialEndsAt!.getTime() > facts.proExpiresAt!.getTime()
        ? facts.trialEndsAt
        : facts.proExpiresAt;
    return { tier: "PRO", reason: "SUBSCRIPTION", endsAt, trialUsed, basicTerms };
  }
  if (trial) {
    return {
      tier: "PRO",
      reason: "TRIAL",
      endsAt: facts.trialEndsAt,
      trialUsed: false,
      basicTerms,
    };
  }
  return { tier: "BASIC", reason: null, endsAt: null, trialUsed, basicTerms };
}

export function trialEndsAtFor(createdAt: Date): Date {
  return new Date(createdAt.getTime() + TRIAL_DAYS * 24 * 60 * 60_000);
}

export function allows(plan: PlanLike, feature: ProFeature): boolean {
  if (plan.tier === "PRO") return true;
  return BASIC_TERMS[plan.basicTerms ?? CURRENT_BASIC_TERMS].includes.has(feature);
}

/** The family's own limits: Pro's, or those of its version of Basic. */
export function limitsFor(plan: PlanLike): PlanLimits {
  return plan.tier === "PRO"
    ? PLAN_LIMITS.PRO
    : BASIC_TERMS[plan.basicTerms ?? CURRENT_BASIC_TERMS].limits;
}

/** Every feature with whether this plan has it (for the app's locks). */
export function featureMap(plan: PlanLike): Record<ProFeature, boolean> {
  return Object.fromEntries(PRO_FEATURES.map((f) => [f, allows(plan, f)])) as Record<
    ProFeature,
    boolean
  >;
}

/** Whether one more member with this role fits the plan. */
export function canAddMember(
  plan: PlanLike,
  role: Role,
  current: { parents: number; kids: number },
): boolean {
  const limits = limitsFor(plan);
  const max = role === "PARENT" ? limits.maxParents : limits.maxKids;
  const count = role === "PARENT" ? current.parents : current.kids;
  return max === null || count < max;
}

// What keeps working, and how, once Pro has ended.

/** Photo proof is only asked for on Pro; the chore's setting is kept for later. */
export function photoRequired(chore: { requiresPhoto: boolean }, plan: PlanLike) {
  return chore.requiresPhoto && allows(plan, "photos");
}

/** Whether approved chores still earn real money. Points are free, so they always do. */
export function earnsCoins(currency: "MONEY" | "POINTS" | "NONE", plan: PlanLike): boolean {
  if (currency === "NONE") return false;
  return currency === "POINTS" || allows(plan, "money");
}

// Gift codes: free Pro for a number of days (friends, family, testers).

/** The longest a single gift code can give. */
export const MAX_GIFT_DAYS = 3650;
export const MAX_GIFT_USES = 10_000;

/**
 * When a gift of `days` ends: added to any gift already running (so two
 * codes stack), otherwise counted from now.
 */
export function giftEndsAt(currentGiftEnd: Date | null, now: Date, days: number): Date {
  const from = currentGiftEnd && currentGiftEnd.getTime() > now.getTime() ? currentGiftEnd : now;
  return new Date(from.getTime() + days * 24 * 60 * 60_000);
}

/** Whether daily texts go out. The number and the choice are kept for when Pro returns. */
export function textsAllowed(plan: PlanLike): boolean {
  return allows(plan, "textMessages");
}

/** Whether new job-board occurrences are planned. Existing ones stay claimable. */
export function boardOpen(plan: PlanLike): boolean {
  return allows(plan, "jobBoard");
}

/** The earliest moment history goes back to, or null for all of it. */
export function historyStart(plan: PlanLike, now: Date): Date | null {
  const days = limitsFor(plan).historyDays;
  return days === null ? null : new Date(now.getTime() - days * 24 * 60 * 60_000);
}
