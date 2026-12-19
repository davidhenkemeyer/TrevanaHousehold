/**
 * Workspaces, their members, and their teams (Trevana Team).
 *
 * Creating a workspace makes the creator its admin, starts the 30-day Pro
 * trial, and adds a first team ("General") so there's somewhere to put work.
 * A workspace always keeps an admin (LAST_ADMIN). Removing someone keeps their
 * history: the membership is deactivated, they leave their teams, and their
 * open tasks become unassigned ("up for grabs").
 */
import type {
  CreateTeamBody,
  CreateWorkspaceBody,
  MyWorkspaces,
  Team as TeamDto,
  UpdateMemberBody,
  UpdateTeamBody,
  UpdateWorkspaceBody,
  WorkspaceDetail,
  WorkspaceMember as WorkspaceMemberDto,
} from "@trevana/team-contracts";
import { teamTrialEndsAt } from "@trevana/team-domain";
import type { Deps } from "../../deps.js";
import { conflict, notFound } from "../../errors.js";
import {
  type DbOrTx,
  requireActiveMembers,
  requireWorkspaceAdmin,
  requireWorkspaceManager,
  requireWorkspaceMember,
} from "./access.js";
import { requireRoomForTeam, requireTeamPro } from "./plans.js";
import { toMemberDto, toTeamDto, toWorkspaceDto } from "./views.js";

/** The first team in a new workspace. */
const FIRST_TEAM_NAME = "General";

export async function listMyWorkspaces(deps: Deps, userId: string): Promise<MyWorkspaces> {
  const members = await deps.db.workspaceMember.findMany({
    where: { userId, active: true },
    include: { workspace: true },
    orderBy: { createdAt: "asc" },
  });
  return {
    workspaces: members.map((m) => ({
      id: m.workspaceId,
      name: m.workspace.name,
      role: m.role,
      memberId: m.id,
    })),
  };
}

export async function createWorkspace(
  deps: Deps,
  userId: string,
  body: CreateWorkspaceBody,
): Promise<WorkspaceDetail> {
  const now = deps.now();
  const workspaceId = await deps.db.$transaction(async (tx) => {
    const workspace = await tx.workspace.create({
      data: {
        name: body.name,
        timeZone: body.timeZone,
        trialEndsAt: teamTrialEndsAt(now),
        createdAt: now,
      },
    });
    const admin = await tx.workspaceMember.create({
      data: { workspaceId: workspace.id, userId, role: "ADMIN", createdAt: now },
    });
    await tx.team.create({
      data: {
        workspaceId: workspace.id,
        name: FIRST_TEAM_NAME,
        createdAt: now,
        members: { create: { memberId: admin.id } },
      },
    });
    return workspace.id;
  });
  return getWorkspace(deps, userId, workspaceId);
}

export async function getWorkspace(
  deps: Deps,
  userId: string,
  workspaceId: string,
): Promise<WorkspaceDetail> {
  const me = await requireWorkspaceMember(deps.db, workspaceId, userId);
  return workspaceDetail(deps.db, workspaceId, me.id, me.role, deps.now());
}

async function workspaceDetail(
  db: DbOrTx,
  workspaceId: string,
  memberId: string,
  role: WorkspaceDetail["me"]["role"],
  now: Date,
): Promise<WorkspaceDetail> {
  const workspace = await db.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
  const members = await db.workspaceMember.findMany({
    where: { workspaceId, active: true },
    include: { user: true },
    orderBy: { createdAt: "asc" },
  });
  const teams = await db.team.findMany({
    where: { workspaceId, archivedAt: null },
    include: { members: { select: { memberId: true } } },
    orderBy: { createdAt: "asc" },
  });
  return {
    workspace: toWorkspaceDto(workspace, now),
    me: { memberId, role },
    members: members.map(toMemberDto),
    teams: teams.map(toTeamDto),
  };
}

export async function updateWorkspace(
  deps: Deps,
  userId: string,
  workspaceId: string,
  body: UpdateWorkspaceBody,
): Promise<WorkspaceDetail> {
  const me = await requireWorkspaceAdmin(deps.db, workspaceId, userId);
  await deps.db.workspace.update({
    where: { id: workspaceId },
    data: {
      ...(body.name !== undefined && { name: body.name }),
      ...(body.timeZone !== undefined && { timeZone: body.timeZone }),
      ...(body.timeTracking !== undefined && { timeTracking: body.timeTracking }),
    },
  });
  return workspaceDetail(deps.db, workspaceId, me.id, me.role, deps.now());
}

async function adminCount(db: DbOrTx, workspaceId: string): Promise<number> {
  return db.workspaceMember.count({ where: { workspaceId, active: true, role: "ADMIN" } });
}

/**
 * Admins change roles. Managers set anyone's capacity; anyone can set their own.
 */
export async function updateMember(
  deps: Deps,
  userId: string,
  workspaceId: string,
  memberId: string,
  body: UpdateMemberBody,
): Promise<WorkspaceMemberDto> {
  const me = await requireWorkspaceMember(deps.db, workspaceId, userId);
  const target = await deps.db.workspaceMember.findFirst({
    where: { id: memberId, workspaceId, active: true },
  });
  if (!target) throw notFound("MEMBER_NOT_FOUND", "That person isn't in this workspace.");

  if (body.role !== undefined && body.role !== target.role) {
    await requireWorkspaceAdmin(deps.db, workspaceId, userId);
    if (target.role === "ADMIN" && (await adminCount(deps.db, workspaceId)) <= 1) {
      throw conflict(
        "LAST_ADMIN",
        "A workspace needs at least one admin. Make someone else an admin first.",
      );
    }
  }
  if (body.weeklyCapacityMinutes !== undefined && target.id !== me.id) {
    await requireWorkspaceManager(deps.db, workspaceId, userId);
  }

  const updated = await deps.db.workspaceMember.update({
    where: { id: target.id },
    data: {
      ...(body.role !== undefined && { role: body.role }),
      ...(body.weeklyCapacityMinutes !== undefined && {
        weeklyCapacityMinutes: body.weeklyCapacityMinutes,
      }),
    },
    include: { user: true },
  });
  return toMemberDto(updated);
}

/** An admin removes someone, or someone leaves. Their history stays. */
export async function removeMember(
  deps: Deps,
  userId: string,
  workspaceId: string,
  memberId: string,
): Promise<void> {
  const me = await requireWorkspaceMember(deps.db, workspaceId, userId);
  if (me.id !== memberId) await requireWorkspaceAdmin(deps.db, workspaceId, userId);
  const target = await deps.db.workspaceMember.findFirst({
    where: { id: memberId, workspaceId, active: true },
  });
  if (!target) throw notFound("MEMBER_NOT_FOUND", "That person isn't in this workspace.");
  if (target.role === "ADMIN" && (await adminCount(deps.db, workspaceId)) <= 1) {
    throw conflict(
      "LAST_ADMIN",
      "A workspace needs at least one admin. Make someone else an admin first.",
    );
  }
  await deps.db.$transaction(async (tx) => {
    await tx.workspaceMember.update({ where: { id: target.id }, data: { active: false } });
    await tx.teamMember.deleteMany({ where: { memberId: target.id } });
    // Their open work goes back up for grabs; finished work keeps their name.
    await tx.taskAssignee.deleteMany({
      where: { memberId: target.id, task: { status: { in: ["OPEN", "IN_PROGRESS"] } } },
    });
    await tx.task.updateMany({
      where: { reviewerId: target.id, status: { notIn: ["DONE", "CANCELED"] } },
      data: { reviewerId: null },
    });
  });
}

export async function createTeam(
  deps: Deps,
  userId: string,
  workspaceId: string,
  body: CreateTeamBody,
): Promise<TeamDto> {
  await requireWorkspaceManager(deps.db, workspaceId, userId);
  await requireRoomForTeam(deps.db, workspaceId, deps.now());
  const memberIds = [...new Set(body.memberIds ?? [])];
  await requireActiveMembers(deps.db, workspaceId, memberIds);
  const team = await deps.db.team.create({
    data: {
      workspaceId,
      name: body.name,
      createdAt: deps.now(),
      members: { create: memberIds.map((memberId) => ({ memberId })) },
    },
    include: { members: { select: { memberId: true } } },
  });
  return toTeamDto(team);
}

export async function updateTeam(
  deps: Deps,
  userId: string,
  workspaceId: string,
  teamId: string,
  body: UpdateTeamBody,
): Promise<TeamDto> {
  await requireWorkspaceManager(deps.db, workspaceId, userId);
  const team = await deps.db.team.findFirst({
    where: { id: teamId, workspaceId, archivedAt: null },
  });
  if (!team) throw notFound("TEAM_NOT_FOUND", "Team not found.");
  const memberIds = body.memberIds ? [...new Set(body.memberIds)] : undefined;
  if (memberIds) await requireActiveMembers(deps.db, workspaceId, memberIds);
  // Turning Sprints on needs Pro; turning them off is always allowed, and keeps everything.
  if (body.sprintsEnabled === true && !team.sprintsEnabled) {
    await requireTeamPro(deps.db, workspaceId, deps.now(), "sprints");
  }
  const updated = await deps.db.$transaction(async (tx) => {
    if (memberIds) {
      await tx.teamMember.deleteMany({ where: { teamId } });
      await tx.teamMember.createMany({ data: memberIds.map((memberId) => ({ teamId, memberId })) });
    }
    return tx.team.update({
      where: { id: teamId },
      data: {
        ...(body.name !== undefined && { name: body.name }),
        ...(body.sprintsEnabled !== undefined && { sprintsEnabled: body.sprintsEnabled }),
      },
      include: { members: { select: { memberId: true } } },
    });
  });
  return toTeamDto(updated);
}

/** A team must belong to the workspace (and not be archived). */
export async function requireTeam(db: DbOrTx, workspaceId: string, teamId: string): Promise<void> {
  const team = await db.team.findFirst({ where: { id: teamId, workspaceId, archivedAt: null } });
  if (!team) throw notFound("TEAM_NOT_FOUND", "Team not found.");
}
