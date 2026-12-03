/**
 * Trevana Team's plans: Free and Pro, per workspace.
 *
 *   Free  up to 5 people and 1 team, the base (tasks, routines, review, the
 *         digest, time tracking), and 30 days of history.
 *   Pro   any number of people and teams, Sprints, workload and time off,
 *         and full history. Priced per person: $6 a month billed yearly,
 *         $8 billed monthly (set in Stripe; see docs/trevana-team.md).
 *
 * Every new workspace gets a 30-day Pro trial, with no card. When Pro ends,
 * nothing is deleted and nobody is removed: Pro features pause, and a
 * workspace over the Free limits can't add people or teams until it fits or
 * subscribes. (The same rules as Trevana Family's plans.)
 *
 * The API enforces this (modules/team/plans.ts); the app only shows it.
 */
export const TEAM_PLAN_TIERS = ["FREE", "PRO"] as const;
export type TeamPlanTier = (typeof TEAM_PLAN_TIERS)[number];

export const TEAM_PRO_FEATURES = [
  /** More than Free's people. */
  "extraMembers",
  /** More than one team. */
  "extraTeams",
  /** Sprints: backlog, estimates, burndown, retro. */
  "sprints",
  /** The workload view and time off. */
  "workload",
  /** History older than Free's window. */
  "fullHistory",
] as const;
export type TeamProFeature = (typeof TEAM_PRO_FEATURES)[number];

export interface TeamPlanLimits {
  /** Null means no limit. */
  maxMembers: number | null;
  maxTeams: number | null;
  historyDays: number | null;
}

export const TEAM_PLAN_LIMITS: Record<TeamPlanTier, TeamPlanLimits> = {
  FREE: { maxMembers: 5, maxTeams: 1, historyDays: 30 },
  PRO: { maxMembers: null, maxTeams: null, historyDays: null },
};

export const TEAM_TRIAL_DAYS = 30;

/** List prices in US cents per person per month, for marketing copy. Checkout uses Stripe's prices. */
export const TEAM_LIST_PRICES = { monthly: 800, yearlyPerMonth: 600 } as const;

export interface TeamPlanFacts {
  trialEndsAt: Date | null;
  /** When the paid period (or a gift) ends. */
  proExpiresAt: Date | null;
}

export interface TeamPlan {
  tier: TeamPlanTier;
  reason: "TRIAL" | "SUBSCRIPTION" | null;
  endsAt: Date | null;
  trialUsed: boolean;
}

export function teamPlan(facts: TeamPlanFacts, now: Date): TeamPlan {
  const t = now.getTime();
  const paid = facts.proExpiresAt !== null && facts.proExpiresAt.getTime() > t;
  const trial = facts.trialEndsAt !== null && facts.trialEndsAt.getTime() > t;
  const trialUsed = facts.trialEndsAt !== null && !trial;
  if (paid) {
    const endsAt =
      trial && facts.trialEndsAt!.getTime() > facts.proExpiresAt!.getTime()
        ? facts.trialEndsAt
        : facts.proExpiresAt;
    return { tier: "PRO", reason: "SUBSCRIPTION", endsAt, trialUsed };
  }
  if (trial) return { tier: "PRO", reason: "TRIAL", endsAt: facts.trialEndsAt, trialUsed: false };
  return { tier: "FREE", reason: null, endsAt: null, trialUsed };
}

export function teamTrialEndsAt(createdAt: Date): Date {
  return new Date(createdAt.getTime() + TEAM_TRIAL_DAYS * 24 * 60 * 60_000);
}

export function teamAllows(plan: Pick<TeamPlan, "tier">, _feature: TeamProFeature): boolean {
  return plan.tier === "PRO";
}

export function teamFeatureMap(plan: Pick<TeamPlan, "tier">): Record<TeamProFeature, boolean> {
  return Object.fromEntries(TEAM_PRO_FEATURES.map((f) => [f, teamAllows(plan, f)])) as Record<
    TeamProFeature,
    boolean
  >;
}

/** Whether one more person fits (counting active members and pending invites). */
export function canAddTeamMember(plan: Pick<TeamPlan, "tier">, current: number): boolean {
  const max = TEAM_PLAN_LIMITS[plan.tier].maxMembers;
  return max === null || current < max;
}

export function canAddTeam(plan: Pick<TeamPlan, "tier">, current: number): boolean {
  const max = TEAM_PLAN_LIMITS[plan.tier].maxTeams;
  return max === null || current < max;
}

/** The earliest moment history goes back to, or null for all of it. */
export function teamHistoryStart(plan: Pick<TeamPlan, "tier">, now: Date): Date | null {
  const days = TEAM_PLAN_LIMITS[plan.tier].historyDays;
  return days === null ? null : new Date(now.getTime() - days * 24 * 60 * 60_000);
}
