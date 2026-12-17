/**
 * Where Trevana Focus's plan limits are enforced (the rules are in
 * @trevana/focus-domain plans.ts). A person's plan is the best of what's
 * running: their Stripe subscription, a gift, or the trial
 * (FocusSubscription, written only by billing/service.ts).
 *
 * Only active goals count; pausing, finishing, or archiving a goal is always
 * allowed. Over the limit (a plan ended or shrank), the newest active goals
 * are "paused by plan" (livePlanGoals): computed here, never stored.
 */
import type { FocusPlanDto } from "@trevana/focus-contracts";
import { type FocusPlan, focusPlanFor, livePlanGoals } from "@trevana/focus-domain";
import type { Deps } from "../../deps.js";
import { AppError } from "../../errors.js";
import type { FocusProfile, FocusSubscription, Prisma } from "../../generated/prisma/client.js";
import { toPlanDto } from "./views.js";

type DbOrTx = Deps["db"] | Prisma.TransactionClient;

/** The plan from a profile and its subscription row (pure). */
export function planFrom(
  profile: Pick<FocusProfile, "trialEndsAt">,
  sub: FocusSubscription | null,
  now: Date,
): FocusPlan {
  return focusPlanFor(
    {
      trialEndsAt: profile.trialEndsAt,
      subscription: sub?.tier ? { tier: sub.tier, endsAt: sub.expiresAt } : null,
      gift: sub?.giftTier && sub.giftEndsAt ? { tier: sub.giftTier, endsAt: sub.giftEndsAt } : null,
    },
    now,
  );
}

/** The person's plan right now. */
export async function planForProfile(
  db: DbOrTx,
  profile: FocusProfile,
  now: Date,
): Promise<FocusPlan> {
  const sub = await db.focusSubscription.findUnique({ where: { userId: profile.userId } });
  return planFrom(profile, sub, now);
}

export function countActiveGoals(db: DbOrTx, userId: string): Promise<number> {
  return db.focusGoal.count({ where: { userId, status: "ACTIVE" } });
}

/** Active goals the plan doesn't cover right now (the newest over its limit). */
export async function goalsPausedByPlan(
  db: DbOrTx,
  profile: FocusProfile,
  now: Date,
): Promise<Set<string>> {
  const plan = await planForProfile(db, profile, now);
  const active = await db.focusGoal.findMany({
    where: { userId: profile.userId, status: "ACTIVE" },
    select: { id: true, createdAt: true },
  });
  const covered = livePlanGoals(active, plan.maxActiveGoals);
  return new Set(active.filter((g) => !covered.has(g.id)).map((g) => g.id));
}

/** Throws GOAL_LIMIT when one more active goal wouldn't fit the plan. */
export async function requireRoomForGoal(
  db: DbOrTx,
  profile: FocusProfile,
  now: Date,
): Promise<void> {
  const plan = await planForProfile(db, profile, now);
  const active = await countActiveGoals(db, profile.userId);
  if (active < plan.maxActiveGoals) return;
  const message =
    plan.tier === null
      ? "Your free trial has ended. Choose a plan to keep working on your goals."
      : `Your plan allows ${plan.maxActiveGoals} active ${plan.maxActiveGoals === 1 ? "goal" : "goals"}. Pause or finish one, or choose a bigger plan.`;
  throw new AppError(403, "GOAL_LIMIT", message, {
    tier: plan.tier,
    maxActiveGoals: plan.maxActiveGoals,
  });
}

/** The plan as the app sees it: today's plan, plus what's paid for and given. */
export async function focusPlanDto(
  db: DbOrTx,
  profile: FocusProfile,
  now: Date,
): Promise<FocusPlanDto> {
  const sub = await db.focusSubscription.findUnique({ where: { userId: profile.userId } });
  const active = await countActiveGoals(db, profile.userId);
  return toPlanDto(planFrom(profile, sub, now), sub, active, now);
}
