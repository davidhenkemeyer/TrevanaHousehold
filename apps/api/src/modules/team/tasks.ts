/**
 * Tasks (Trevana Team): listing, creating, editing, actions, comments, time
 * entries, and the Today screen.
 *
 * Status changes go only through transitionTask(). Who may edit a task: its
 * assignees, its creator, and managers. Anyone in the workspace can comment.
 * Time entries need the workspace's time tracking on; each person sees only
 * their own entries, plus every task's total (nobody's time is compared).
 */
import { addDays, instantToPlainDate, zonedDateTimeToInstant } from "@trevana/domain";
import type {
  CreateCommentBody,
  CreateTaskBody,
  CreateTimeEntryBody,
  ListTasksQuery,
  Task as TaskDto,
  TaskActionBody,
  TaskComment as TaskCommentDto,
  TaskDetail,
  TaskList,
  TimeEntry as TimeEntryDto,
  Today,
  UpdateTaskBody,
} from "@trevana/team-contracts";
import { RANK_STEP, type WorkspaceRole, canManage, teamHistoryStart } from "@trevana/team-domain";
import type { Deps } from "../../deps.js";
import { AppError, forbidden, notFound } from "../../errors.js";
import type { Prisma, WorkspaceMember } from "../../generated/prisma/client.js";
import { type DbOrTx, requireActiveMembers, requireWorkspaceMember } from "./access.js";
import { planOfWorkspace } from "./plans.js";
import { leaveSprint } from "./sprints.js";
import { transitionTask } from "./transitions.js";
import {
  type TaskRow,
  type TaskViewer,
  loggedMinutes,
  taskInclude,
  toCommentDto,
  toEventDto,
  toTaskDto,
  toTimeEntryDto,
} from "./views.js";
import { requireTeam } from "./workspaces.js";

async function viewerFor(
  db: DbOrTx,
  workspaceId: string,
  member: WorkspaceMember,
  now: Date,
  tasks: readonly TaskRow[],
): Promise<TaskViewer> {
  const workspace = await db.workspace.findUniqueOrThrow({
    where: { id: workspaceId },
    select: { timeTracking: true },
  });
  return {
    member,
    now,
    timeTracking: workspace.timeTracking,
    logged: workspace.timeTracking
      ? await loggedMinutes(
          db,
          tasks.map((t) => t.id),
        )
      : new Map(),
  };
}

/** Task rows → responses, for this viewer (shared with sprints.ts). */
export async function taskDtos(
  db: DbOrTx,
  workspaceId: string,
  member: WorkspaceMember,
  now: Date,
  tasks: readonly TaskRow[],
): Promise<TaskDto[]> {
  const viewer = await viewerFor(db, workspaceId, member, now, tasks);
  return tasks.map((t) => toTaskDto(t, viewer));
}

async function loadTask(db: DbOrTx, workspaceId: string, taskId: string): Promise<TaskRow> {
  const task = await db.task.findFirst({
    where: { id: taskId, workspaceId },
    include: taskInclude,
  });
  if (!task) throw notFound("TASK_NOT_FOUND", "Task not found.");
  return task;
}

/** Open tasks first by due date (undated last), then newest. */
const taskOrder: Prisma.TaskOrderByWithRelationInput[] = [
  { dueAt: { sort: "asc", nulls: "last" } },
  { number: "desc" },
];

export async function listTasks(
  deps: Deps,
  userId: string,
  workspaceId: string,
  query: ListTasksQuery,
): Promise<TaskList> {
  const me = await requireWorkspaceMember(deps.db, workspaceId, userId);
  const now = deps.now();
  const workspace = await deps.db.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
  const historyStart = teamHistoryStart(planOfWorkspace(workspace, now), now);
  const assignee = query.assignee === "me" ? me.id : query.assignee;
  const tasks = await deps.db.task.findMany({
    where: {
      workspaceId,
      ...(query.teamId && { teamId: query.teamId }),
      ...(assignee && { assignees: { some: { memberId: assignee } } }),
      ...(query.includeClosed === "true"
        ? historyStart
          ? {
              OR: [
                { status: { notIn: ["DONE", "CANCELED"] } },
                { updatedAt: { gte: historyStart } },
              ],
            }
          : {}
        : { status: { notIn: ["DONE", "CANCELED"] } }),
    },
    include: taskInclude,
    orderBy: taskOrder,
    take: 500,
  });
  return { tasks: await taskDtos(deps.db, workspaceId, me, now, tasks) };
}

export async function createTask(
  deps: Deps,
  userId: string,
  workspaceId: string,
  body: CreateTaskBody,
): Promise<TaskDto> {
  const me = await requireWorkspaceMember(deps.db, workspaceId, userId);
  await requireTeam(deps.db, workspaceId, body.teamId);
  const assigneeIds = [...new Set(body.assigneeIds ?? [])];
  await requireActiveMembers(deps.db, workspaceId, [
    ...assigneeIds,
    ...(body.reviewerId ? [body.reviewerId] : []),
  ]);
  const now = deps.now();
  const task = await deps.db.$transaction(async (tx) => {
    // Claim the next number atomically ("#42").
    const { nextTaskNumber } = await tx.workspace.update({
      where: { id: workspaceId },
      data: { nextTaskNumber: { increment: 1 } },
      select: { nextTaskNumber: true },
    });
    const created = await tx.task.create({
      data: {
        workspaceId,
        teamId: body.teamId,
        number: nextTaskNumber - 1,
        // New tasks go to the bottom of the backlog.
        backlogRank: (nextTaskNumber - 1) * RANK_STEP,
        title: body.title,
        description: body.description ?? "",
        dueAt: body.dueAt ? new Date(body.dueAt) : null,
        reviewerId: body.reviewerId ?? null,
        createdById: me.id,
        estimateMinutes: body.estimateMinutes ?? null,
        checklist: body.checklist ?? [],
        createdAt: now,
        assignees: { create: assigneeIds.map((memberId) => ({ memberId })) },
      },
    });
    await tx.taskEvent.create({
      data: {
        taskId: created.id,
        actorId: me.id,
        action: "created",
        toStatus: "OPEN",
        createdAt: now,
      },
    });
    return tx.task.findUniqueOrThrow({ where: { id: created.id }, include: taskInclude });
  });
  const [dto] = await taskDtos(deps.db, workspaceId, me, now, [task]);
  return dto!;
}

export async function getTask(
  deps: Deps,
  userId: string,
  workspaceId: string,
  taskId: string,
): Promise<TaskDetail> {
  const me = await requireWorkspaceMember(deps.db, workspaceId, userId);
  return taskDetail(deps.db, workspaceId, taskId, me, deps.now());
}

async function taskDetail(
  db: DbOrTx,
  workspaceId: string,
  taskId: string,
  me: WorkspaceMember,
  now: Date,
): Promise<TaskDetail> {
  const task = await loadTask(db, workspaceId, taskId);
  const viewer = await viewerFor(db, workspaceId, me, now, [task]);
  const comments = await db.taskComment.findMany({
    where: { taskId },
    orderBy: { createdAt: "asc" },
  });
  const events = await db.taskEvent.findMany({ where: { taskId }, orderBy: { createdAt: "asc" } });
  const timeEntries = viewer.timeTracking
    ? await db.timeEntry.findMany({
        where: { taskId, memberId: me.id },
        orderBy: { createdAt: "asc" },
      })
    : [];
  return {
    task: toTaskDto(task, viewer),
    comments: comments.map(toCommentDto),
    events: events.map(toEventDto),
    timeEntries: timeEntries.map(toTimeEntryDto),
  };
}

/** Assignees, the creator, and managers may edit a task. */
function requireEditor(task: TaskRow, me: WorkspaceMember): void {
  const isAssignee = task.assignees.some((a) => a.memberId === me.id);
  if (!isAssignee && task.createdById !== me.id && !canManage(me.role as WorkspaceRole)) {
    throw forbidden(
      "NOT_ASSIGNED",
      "Only the people on this task, its creator, or a manager can edit it.",
    );
  }
}

export async function updateTask(
  deps: Deps,
  userId: string,
  workspaceId: string,
  taskId: string,
  body: UpdateTaskBody,
): Promise<TaskDetail> {
  const me = await requireWorkspaceMember(deps.db, workspaceId, userId);
  const task = await loadTask(deps.db, workspaceId, taskId);
  requireEditor(task, me);
  if (body.teamId) await requireTeam(deps.db, workspaceId, body.teamId);
  const assigneeIds = body.assigneeIds ? [...new Set(body.assigneeIds)] : undefined;
  await requireActiveMembers(deps.db, workspaceId, [
    ...(assigneeIds ?? []),
    ...(body.reviewerId ? [body.reviewerId] : []),
  ]);
  const now = deps.now();
  await deps.db.$transaction(async (tx) => {
    // A task that moves to another team leaves its sprint (sprints are per team).
    if (body.teamId !== undefined && body.teamId !== task.teamId && task.sprintId) {
      await leaveSprint(tx, task.id, me.id, now);
    }
    if (assigneeIds) {
      await tx.taskAssignee.deleteMany({ where: { taskId } });
      await tx.taskAssignee.createMany({
        data: assigneeIds.map((memberId) => ({ taskId, memberId })),
      });
    }
    await tx.task.update({
      where: { id: taskId },
      data: {
        version: { increment: 1 },
        ...(body.teamId !== undefined && { teamId: body.teamId }),
        ...(body.title !== undefined && { title: body.title }),
        ...(body.description !== undefined && { description: body.description }),
        ...(body.dueAt !== undefined && { dueAt: body.dueAt ? new Date(body.dueAt) : null }),
        ...(body.reviewerId !== undefined && { reviewerId: body.reviewerId }),
        ...(body.estimateMinutes !== undefined && { estimateMinutes: body.estimateMinutes }),
        ...(body.checklist !== undefined && { checklist: body.checklist }),
      },
    });
    await tx.taskEvent.create({
      data: { taskId, actorId: me.id, action: "edited", createdAt: now },
    });
  });
  return taskDetail(deps.db, workspaceId, taskId, me, now);
}

export async function actOnTask(
  deps: Deps,
  userId: string,
  workspaceId: string,
  taskId: string,
  body: TaskActionBody,
): Promise<TaskDetail> {
  const me = await requireWorkspaceMember(deps.db, workspaceId, userId);
  await loadTask(deps.db, workspaceId, taskId);
  const now = deps.now();
  await deps.db.$transaction((tx) =>
    transitionTask(tx, {
      taskId,
      actor: me,
      action: body.action,
      note: body.note,
      expectedVersion: body.expectedVersion,
      now,
    }),
  );
  return taskDetail(deps.db, workspaceId, taskId, me, now);
}

export async function addComment(
  deps: Deps,
  userId: string,
  workspaceId: string,
  taskId: string,
  body: CreateCommentBody,
): Promise<TaskCommentDto> {
  const me = await requireWorkspaceMember(deps.db, workspaceId, userId);
  await loadTask(deps.db, workspaceId, taskId);
  const comment = await deps.db.taskComment.create({
    data: { taskId, authorId: me.id, body: body.body, createdAt: deps.now() },
  });
  return toCommentDto(comment);
}

export async function addTimeEntry(
  deps: Deps,
  userId: string,
  workspaceId: string,
  taskId: string,
  body: CreateTimeEntryBody,
): Promise<TimeEntryDto> {
  const me = await requireWorkspaceMember(deps.db, workspaceId, userId);
  const workspace = await deps.db.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
  if (!workspace.timeTracking) {
    throw new AppError(409, "TIME_TRACKING_OFF", "Time tracking is turned off for this workspace.");
  }
  await loadTask(deps.db, workspaceId, taskId);
  const now = deps.now();
  const loggedOn = body.loggedOn ?? instantToPlainDate(now, workspace.timeZone);
  const entry = await deps.db.timeEntry.create({
    data: {
      taskId,
      memberId: me.id,
      minutes: body.minutes,
      note: body.note ?? null,
      loggedOn: new Date(`${loggedOn}T00:00:00Z`),
      createdAt: now,
    },
  });
  return toTimeEntryDto(entry);
}

/** People delete only their own entries (allowed even with time tracking off). */
export async function deleteTimeEntry(
  deps: Deps,
  userId: string,
  workspaceId: string,
  taskId: string,
  entryId: string,
): Promise<void> {
  const me = await requireWorkspaceMember(deps.db, workspaceId, userId);
  const { count } = await deps.db.timeEntry.deleteMany({
    where: { id: entryId, taskId, memberId: me.id, task: { workspaceId } },
  });
  if (count === 0) throw notFound("TIME_ENTRY_NOT_FOUND", "Time entry not found.");
}

/**
 * The home screen: the caller's open work by when it's due, what's waiting
 * for their review, and unassigned work in their teams.
 */
export async function today(deps: Deps, userId: string, workspaceId: string): Promise<Today> {
  const me = await requireWorkspaceMember(deps.db, workspaceId, userId);
  const now = deps.now();
  const workspace = await deps.db.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
  const todayDate = instantToPlainDate(now, workspace.timeZone);
  const endOfToday = zonedDateTimeToInstant(addDays(todayDate, 1), "00:00", workspace.timeZone);

  const mine = await deps.db.task.findMany({
    where: {
      workspaceId,
      status: { in: ["OPEN", "IN_PROGRESS"] },
      assignees: { some: { memberId: me.id } },
    },
    include: taskInclude,
    orderBy: taskOrder,
    take: 300,
  });
  const myTeams = await deps.db.teamMember.findMany({
    where: { memberId: me.id },
    select: { teamId: true },
  });
  const teamIds = myTeams.map((t) => t.teamId);
  const manager = canManage(me.role as WorkspaceRole);
  const toReview = await deps.db.task.findMany({
    where: {
      workspaceId,
      status: "IN_REVIEW",
      OR: [{ reviewerId: me.id }, ...(manager ? [{ teamId: { in: teamIds } }] : [])],
    },
    include: taskInclude,
    orderBy: taskOrder,
    take: 100,
  });
  const upForGrabs = await deps.db.task.findMany({
    where: { workspaceId, status: "OPEN", teamId: { in: teamIds }, assignees: { none: {} } },
    include: taskInclude,
    orderBy: taskOrder,
    take: 50,
  });

  const all = await taskDtos(deps.db, workspaceId, me, now, [...mine, ...toReview, ...upForGrabs]);
  const byId = new Map(all.map((t) => [t.id, t]));
  const pick = (rows: TaskRow[]) => rows.map((r) => byId.get(r.id)!);
  const due = (t: TaskRow) => t.dueAt?.getTime() ?? Number.POSITIVE_INFINITY;
  return {
    overdue: pick(mine.filter((t) => due(t) < now.getTime())),
    dueToday: pick(mine.filter((t) => due(t) >= now.getTime() && due(t) < endOfToday.getTime())),
    upcoming: pick(mine.filter((t) => due(t) >= endOfToday.getTime())),
    toReview: pick(toReview),
    upForGrabs: pick(upForGrabs),
  };
}
