/**
 * Workspace-level authorization for Trevana Team. Every workspace-scoped
 * request goes through one of these, which load the caller's *current*
 * membership. A non-member gets 404, not 403, so workspace ids can't be
 * probed (the same rule as families).
 */
import { type WorkspaceRole, canAdminister, canManage } from "@trevana/team-domain";
import type { Deps } from "../../deps.js";
import { forbidden, notFound } from "../../errors.js";
import type { Prisma, WorkspaceMember } from "../../generated/prisma/client.js";

export type DbOrTx = Deps["db"] | Prisma.TransactionClient;

export async function requireWorkspaceMember(
  db: DbOrTx,
  workspaceId: string,
  userId: string,
): Promise<WorkspaceMember> {
  const member = await db.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
  });
  if (!member?.active) throw notFound("WORKSPACE_NOT_FOUND", "Workspace not found.");
  return member;
}

/** Managers and admins: teams, routines, anyone's tasks. */
export async function requireWorkspaceManager(
  db: DbOrTx,
  workspaceId: string,
  userId: string,
): Promise<WorkspaceMember> {
  const member = await requireWorkspaceMember(db, workspaceId, userId);
  if (!canManage(member.role as WorkspaceRole)) {
    throw forbidden("MANAGER_REQUIRED", "Only a manager or an admin can do that.");
  }
  return member;
}

/** Admins: members, roles, invites, billing, workspace settings. */
export async function requireWorkspaceAdmin(
  db: DbOrTx,
  workspaceId: string,
  userId: string,
): Promise<WorkspaceMember> {
  const member = await requireWorkspaceMember(db, workspaceId, userId);
  if (!canAdminister(member.role as WorkspaceRole)) {
    throw forbidden("ADMIN_REQUIRED", "Only an admin can do that.");
  }
  return member;
}

/** Checks that every id is an active member of the workspace (for assignees, reviewers, teams). */
export async function requireActiveMembers(
  db: DbOrTx,
  workspaceId: string,
  memberIds: readonly string[],
): Promise<void> {
  const unique = [...new Set(memberIds)];
  if (unique.length === 0) return;
  const found = await db.workspaceMember.count({
    where: { workspaceId, id: { in: unique }, active: true },
  });
  if (found !== unique.length) {
    throw notFound("MEMBER_NOT_FOUND", "Someone in that list isn't in this workspace.");
  }
}
