/**
 * A workspace's plan (Free or Pro) and the checks that enforce it. The rules
 * live in @trevana/team-domain (plans.ts); this is the only place the API
 * applies them. Billing (Stripe, per seat) arrives in a later stage; until
 * then Pro comes from the trial.
 */
import type { TeamPlanDto } from "@trevana/team-contracts";
import {
  TEAM_PLAN_LIMITS,
  type TeamPlan,
  type TeamProFeature,
  canAddTeam,
  canAddTeamMember,
  teamAllows,
  teamFeatureMap,
  teamPlan,
} from "@trevana/team-domain";
import { AppError } from "../../errors.js";
import type { DbOrTx } from "./access.js";

export interface WorkspacePlanRow {
  trialEndsAt: Date | null;
}

export function planOfWorkspace(row: WorkspacePlanRow, now: Date): TeamPlan {
  return teamPlan({ trialEndsAt: row.trialEndsAt, proExpiresAt: null }, now);
}

export async function loadTeamPlan(db: DbOrTx, workspaceId: string, now: Date): Promise<TeamPlan> {
  const row = await db.workspace.findUniqueOrThrow({
    where: { id: workspaceId },
    select: { trialEndsAt: true },
  });
  return planOfWorkspace(row, now);
}

export function toTeamPlanDto(row: WorkspacePlanRow, now: Date): TeamPlanDto {
  const plan = planOfWorkspace(row, now);
  return {
    tier: plan.tier,
    reason: plan.reason,
    endsAt: plan.endsAt?.toISOString() ?? null,
    trialUsed: plan.trialUsed,
    features: teamFeatureMap(plan),
    limits: TEAM_PLAN_LIMITS[plan.tier],
  };
}

const FEATURE_NAMES: Record<TeamProFeature, string> = {
  extraMembers: "More than 5 people",
  extraTeams: "More than one team",
  sprints: "Sprints",
  workload: "Workload and time off",
  fullHistory: "Full history",
};

export function teamProRequired(feature: TeamProFeature): AppError {
  return new AppError(
    403,
    "PRO_REQUIRED",
    `${FEATURE_NAMES[feature]} is part of Trevana Team Pro.`,
    { feature },
  );
}

export async function requireTeamPro(
  db: DbOrTx,
  workspaceId: string,
  now: Date,
  feature: TeamProFeature,
): Promise<void> {
  if (!teamAllows(await loadTeamPlan(db, workspaceId, now), feature)) {
    throw teamProRequired(feature);
  }
}

/** One more person (counting pending invites, so invites can't overshoot the plan). */
export async function requireRoomForMember(
  db: DbOrTx,
  workspaceId: string,
  now: Date,
  options: { countingInvites: boolean },
): Promise<void> {
  const plan = await loadTeamPlan(db, workspaceId, now);
  const members = await db.workspaceMember.count({ where: { workspaceId, active: true } });
  const invites = options.countingInvites
    ? await db.workspaceInvite.count({
        where: { workspaceId, acceptedAt: null, revokedAt: null, expiresAt: { gt: now } },
      })
    : 0;
  if (!canAddTeamMember(plan, members + invites)) {
    throw new AppError(
      403,
      "PRO_REQUIRED",
      `Free includes up to ${TEAM_PLAN_LIMITS.FREE.maxMembers} people (counting pending invitations). Trevana Team Pro has room for everyone.`,
      { feature: "extraMembers" satisfies TeamProFeature },
    );
  }
}

export async function requireRoomForTeam(
  db: DbOrTx,
  workspaceId: string,
  now: Date,
): Promise<void> {
  const plan = await loadTeamPlan(db, workspaceId, now);
  const teams = await db.team.count({ where: { workspaceId, archivedAt: null } });
  if (!canAddTeam(plan, teams)) throw teamProRequired("extraTeams");
}
