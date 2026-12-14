/**
 * Where Trevana Focus's plan limits are enforced (the rules are in
 * @trevana/focus-domain plans.ts). Only active goals count; pausing,
 * finishing, or archiving a goal is always allowed.
 */
import { type FocusPlan, focusPlanFor } from "@trevana/focus-domain";
import type { Deps } from "../../deps.js";
import { AppError } from "../../errors.js";
import type { FocusProfile, Prisma } from "../../generated/prisma/client.js";

type DbOrTx = Deps["db"] | Prisma.TransactionClient;

export function planForProfile(profile: FocusProfile, now: Date): FocusPlan {
  // Subscriptions arrive with billing (a later stage); until then, the trial.
  return focusPlanFor({ trialEndsAt: profile.trialEndsAt, subscription: null }, now);
}

export function countActiveGoals(db: DbOrTx, userId: string): Promise<number> {
  return db.focusGoal.count({ where: { userId, status: "ACTIVE" } });
}

/** Throws GOAL_LIMIT when one more active goal wouldn't fit the plan. */
export async function requireRoomForGoal(
  db: DbOrTx,
  profile: FocusProfile,
  now: Date,
): Promise<void> {
  const plan = planForProfile(profile, now);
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
