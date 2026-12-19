/**
 * Team database rows → API responses. Every Team response goes through
 * here, so shapes stay consistent and nothing private leaks (for example,
 * other people's time entries).
 */
import type {
  ChecklistItem,
  Task as TaskDto,
  Team as TeamDto,
  TaskComment as TaskCommentDto,
  TaskEvent as TaskEventDto,
  TimeEntry as TimeEntryDto,
  TimeOff as TimeOffDto,
  Workspace as WorkspaceDto,
  WorkspaceInvite as WorkspaceInviteDto,
  WorkspaceMember as WorkspaceMemberDto,
} from "@trevana/team-contracts";
import {
  type TaskStatus,
  type WorkspaceRole,
  availableTaskActions,
  isOverdue,
} from "@trevana/team-domain";
import type {
  Prisma,
  TaskComment,
  TaskEvent,
  Team,
  TimeEntry,
  TimeOff,
  User,
  Workspace,
  WorkspaceInvite,
  WorkspaceMember,
} from "../../generated/prisma/client.js";
import type { DbOrTx } from "./access.js";
import { toTeamPlanDto } from "./plans.js";

export function toWorkspaceDto(workspace: Workspace, now: Date): WorkspaceDto {
  return {
    id: workspace.id,
    name: workspace.name,
    timeZone: workspace.timeZone,
    timeTracking: workspace.timeTracking,
    plan: toTeamPlanDto(workspace, now),
    createdAt: workspace.createdAt.toISOString(),
  };
}

export function toMemberDto(member: WorkspaceMember & { user: User }): WorkspaceMemberDto {
  return {
    id: member.id,
    userId: member.userId,
    displayName: member.user.displayName,
    avatarColor: member.user.avatarColor,
    email: member.user.email,
    role: member.role,
    weeklyCapacityMinutes: member.weeklyCapacityMinutes,
    joinedAt: member.createdAt.toISOString(),
  };
}

export function toTeamDto(team: Team & { members: { memberId: string }[] }): TeamDto {
  return {
    id: team.id,
    name: team.name,
    memberIds: team.members.map((m) => m.memberId),
    sprintsEnabled: team.sprintsEnabled,
  };
}

export function toInviteDto(invite: WorkspaceInvite): WorkspaceInviteDto {
  return {
    id: invite.id,
    email: invite.email,
    role: invite.role,
    expiresAt: invite.expiresAt.toISOString(),
    createdAt: invite.createdAt.toISOString(),
  };
}

/** Include this on a Task to build its view. */
export const taskInclude = {
  assignees: { select: { memberId: true } },
  _count: { select: { comments: true } },
} as const satisfies Prisma.TaskInclude;

export type TaskRow = Prisma.TaskGetPayload<{ include: typeof taskInclude }>;

export interface TaskViewer {
  member: WorkspaceMember;
  now: Date;
  /** The workspace has time tracking on. */
  timeTracking: boolean;
  /** Total minutes logged per task id (only read when time tracking is on). */
  logged: ReadonlyMap<string, number>;
}

/** Total time logged on each task, for a list of tasks. */
export async function loggedMinutes(
  db: DbOrTx,
  taskIds: readonly string[],
): Promise<Map<string, number>> {
  if (taskIds.length === 0) return new Map();
  const rows = await db.timeEntry.groupBy({
    by: ["taskId"],
    where: { taskId: { in: [...taskIds] } },
    _sum: { minutes: true },
  });
  return new Map(rows.map((r) => [r.taskId, r._sum.minutes ?? 0]));
}

export function checklistOf(value: Prisma.JsonValue): ChecklistItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (item && typeof item === "object" && !Array.isArray(item)) {
      const text = (item as Record<string, unknown>).text;
      const done = (item as Record<string, unknown>).done;
      if (typeof text === "string") return [{ text, done: done === true }];
    }
    return [];
  });
}

export function toTaskDto(task: TaskRow, viewer: TaskViewer): TaskDto {
  const assigneeIds = task.assignees.map((a) => a.memberId);
  const status = task.status as TaskStatus;
  return {
    id: task.id,
    number: task.number,
    teamId: task.teamId,
    title: task.title,
    description: task.description,
    status,
    dueAt: task.dueAt?.toISOString() ?? null,
    overdue: isOverdue({ status, dueAt: task.dueAt }, viewer.now),
    assigneeIds,
    reviewerId: task.reviewerId,
    createdById: task.createdById,
    estimateMinutes: task.estimateMinutes,
    sprintId: task.sprintId,
    carriedOverFrom: task.carriedOverFrom,
    loggedMinutes: viewer.timeTracking ? (viewer.logged.get(task.id) ?? 0) : null,
    checklist: checklistOf(task.checklist),
    commentCount: task._count.comments,
    version: task.version,
    availableActions: availableTaskActions(
      { status, hasAssignees: assigneeIds.length > 0, hasReviewer: task.reviewerId !== null },
      {
        role: viewer.member.role as WorkspaceRole,
        isAssignee: assigneeIds.includes(viewer.member.id),
        isReviewer: task.reviewerId === viewer.member.id,
        isCreator: task.createdById === viewer.member.id,
      },
    ),
    createdAt: task.createdAt.toISOString(),
    completedAt: task.completedAt?.toISOString() ?? null,
  };
}

export function toCommentDto(comment: TaskComment): TaskCommentDto {
  return {
    id: comment.id,
    authorId: comment.authorId,
    body: comment.body,
    createdAt: comment.createdAt.toISOString(),
  };
}

export function toEventDto(event: TaskEvent): TaskEventDto {
  return {
    id: event.id,
    actorId: event.actorId,
    action: event.action,
    fromStatus: event.fromStatus,
    toStatus: event.toStatus,
    note: event.note,
    createdAt: event.createdAt.toISOString(),
  };
}

export function toTimeEntryDto(entry: TimeEntry): TimeEntryDto {
  return {
    id: entry.id,
    memberId: entry.memberId,
    minutes: entry.minutes,
    note: entry.note,
    loggedOn: entry.loggedOn.toISOString().slice(0, 10),
    createdAt: entry.createdAt.toISOString(),
  };
}

/** A @db.Date column as "YYYY-MM-DD". */
export function dateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function toTimeOffDto(entry: TimeOff): TimeOffDto {
  return {
    id: entry.id,
    memberId: entry.memberId,
    startDate: dateOnly(entry.startDate),
    endDate: dateOnly(entry.endDate),
    createdAt: entry.createdAt.toISOString(),
  };
}
