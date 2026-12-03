/**
 * Who can do what in a workspace.
 *
 *   ADMIN    everything: members and roles, billing, workspace settings
 *   MANAGER  teams, routines, and tasks for everyone; reviews any task
 *   MEMBER   their own tasks, comments, and taking unassigned work
 *
 * A workspace always keeps at least one admin.
 */
export const WORKSPACE_ROLES = ["ADMIN", "MANAGER", "MEMBER"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export const WORKSPACE_ROLE_LABELS: Record<WorkspaceRole, string> = {
  ADMIN: "Admin",
  MANAGER: "Manager",
  MEMBER: "Member",
};

/** Members, roles, invites, billing, and workspace settings. */
export function canAdminister(role: WorkspaceRole): boolean {
  return role === "ADMIN";
}

/** Teams, routines, and anyone's tasks; reviewing any task. */
export function canManage(role: WorkspaceRole): boolean {
  return role === "ADMIN" || role === "MANAGER";
}

/** The default weekly capacity for a new member, in minutes (a full-time week). */
export const DEFAULT_WEEKLY_CAPACITY_MINUTES = 40 * 60;
/** Capacity can be set from 0 (not planned for) to 80 hours a week. */
export const MAX_WEEKLY_CAPACITY_MINUTES = 80 * 60;
