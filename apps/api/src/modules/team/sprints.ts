/**
 * The Sprints layer (Trevana Team, Pro): a team's sprints, its backlog, and
 * moving tasks between them. Rules live in @trevana/team-domain (sprints.ts).
 *
 * - Only this file changes Task.sprintId, Task.backlogRank, and SprintEntry
 *   rows. Sprints never change a task's status (that's transitionTask()).
 * - Every task that was ever in a sprint has a SprintEntry, so burndown and
 *   velocity (computed here, never stored) survive carry-over.
 * - Finishing is a manager's choice: unfinished tasks are carried over into
 *   the next planned sprint (made if there isn't one), with a note and no
 *   "failed" label.
 * - Burndown and velocity are the team's, never per person.
 * - Reading needs Pro and the team's Sprints on; turning Sprints off hides
 *   all of this and keeps it.
 */
import {
  type PlainDate,
  addDays,
  instantToPlainDate,
  maxDate,
  parsePlainDate,
} from "@trevana/domain";
import type {
  Backlog,
  CreateSprintBody,
  MoveInBacklogBody,
  Sprint as SprintDto,
  SprintDetail,
  SprintList,
  SprintTasksBody,
  UpdateSprintBody,
} from "@trevana/team-contracts";
import {
  MAX_SPRINT_TASKS,
  type DateRange,
  burndown,
  capacityFit,
  capacityForDays,
  rankBetween,
  sprintEndDate,
  sprintEnded,
  sprintWeeks,
  velocity,
} from "@trevana/team-domain";
import type { Deps } from "../../deps.js";
import { AppError, conflict, notFound } from "../../errors.js";
import type { Prisma, Sprint, Team } from "../../generated/prisma/client.js";
import { type DbOrTx, requireWorkspaceManager, requireWorkspaceMember } from "./access.js";
import { requireTeamPro } from "./plans.js";
import { taskDtos } from "./tasks.js";
import { dateOnly, taskInclude } from "./views.js";

const OPEN_STATUSES = ["OPEN", "IN_PROGRESS", "IN_REVIEW"] as const;
const asDate = (day: string) => new Date(`${day}T00:00:00Z`);
const rangeOf = (s: Pick<Sprint, "startDate" | "endDate">): DateRange => ({
  start: parsePlainDate(dateOnly(s.startDate)),
  end: parsePlainDate(dateOnly(s.endDate)),
});

async function workspaceZone(db: DbOrTx, workspaceId: string): Promise<string> {
  const ws = await db.workspace.findUniqueOrThrow({
    where: { id: workspaceId },
    select: { timeZone: true },
  });
  return ws.timeZone;
}

/** The team, if it uses Sprints and the workspace has Pro. */
async function requireSprintTeam(
  db: DbOrTx,
  workspaceId: string,
  teamId: string,
  now: Date,
): Promise<Team> {
  const team = await db.team.findFirst({ where: { id: teamId, workspaceId, archivedAt: null } });
  if (!team) throw notFound("TEAM_NOT_FOUND", "Team not found.");
  await requireTeamPro(db, workspaceId, now, "sprints");
  if (!team.sprintsEnabled) {
    throw conflict(
      "SPRINTS_OFF",
      "Sprints are turned off for this team. A manager can turn them on.",
    );
  }
  return team;
}

async function loadSprint(db: DbOrTx, teamId: string, sprintId: string): Promise<Sprint> {
  const sprint = await db.sprint.findFirst({ where: { id: sprintId, teamId } });
  if (!sprint) throw notFound("SPRINT_NOT_FOUND", "Sprint not found.");
  return sprint;
}

/** Sprint rows → responses, with each one's capacity and planned hours. */
async function sprintDtos(
  db: DbOrTx,
  team: Team,
  sprints: readonly Sprint[],
  today: PlainDate,
): Promise<SprintDto[]> {
  if (sprints.length === 0) return [];
  const members = await db.teamMember.findMany({
    where: { teamId: team.id, member: { active: true } },
    select: { member: { select: { id: true, weeklyCapacityMinutes: true } } },
  });
  const ids = sprints.map((s) => s.id);
  const timeOff = await db.timeOff.findMany({
    where: { memberId: { in: members.map((m) => m.member.id) } },
  });
  const tasks = await db.task.findMany({
    where: { sprintId: { in: ids }, status: { not: "CANCELED" } },
    select: { sprintId: true, estimateMinutes: true },
  });
  const done = await db.sprintEntry.findMany({
    where: { sprintId: { in: ids }, outcome: "DONE" },
    select: { sprintId: true, estimateMinutes: true },
  });
  return sprints.map((sprint) => {
    const range = rangeOf(sprint);
    const capacity = members.reduce((sum, { member }) => {
      const away = timeOff.filter((t) => t.memberId === member.id).map((t) => rangeOf(t));
      return sum + capacityForDays(member.weeklyCapacityMinutes, range, away);
    }, 0);
    const mine = tasks.filter((t) => t.sprintId === sprint.id);
    const planned = mine.reduce((sum, t) => sum + (t.estimateMinutes ?? 0), 0);
    return {
      id: sprint.id,
      teamId: sprint.teamId,
      number: sprint.number,
      goal: sprint.goal,
      status: sprint.status,
      startDate: range.start,
      endDate: range.end,
      weeks: sprintWeeks(range),
      ended: sprint.status === "ACTIVE" && sprintEnded(range, today),
      capacityMinutes: capacity,
      plannedMinutes: planned,
      unestimatedCount: mine.filter((t) => t.estimateMinutes === null).length,
      taskCount: mine.length,
      fit: capacityFit(planned, capacity),
      completedMinutes:
        sprint.status === "COMPLETED"
          ? done
              .filter((e) => e.sprintId === sprint.id)
              .reduce((sum, e) => sum + (e.estimateMinutes ?? 0), 0)
          : null,
      startedAt: sprint.startedAt?.toISOString() ?? null,
      completedAt: sprint.completedAt?.toISOString() ?? null,
    };
  });
}

export async function listSprints(
  deps: Deps,
  userId: string,
  workspaceId: string,
  teamId: string,
): Promise<SprintList> {
  await requireWorkspaceMember(deps.db, workspaceId, userId);
  const now = deps.now();
  const team = await requireSprintTeam(deps.db, workspaceId, teamId, now);
  const today = instantToPlainDate(now, await workspaceZone(deps.db, workspaceId));
  const sprints = await deps.db.sprint.findMany({
    where: { teamId },
    orderBy: { number: "desc" },
    take: 100,
  });
  const dtos = await sprintDtos(deps.db, team, sprints, today);
  return {
    sprints: dtos,
    velocity: velocity(
      dtos
        .filter((s) => s.status === "COMPLETED")
        .map((s) => ({ number: s.number, completedMinutes: s.completedMinutes ?? 0 })),
    ),
  };
}

/** Claims the team's next sprint number and creates a planned sprint. */
async function newSprint(
  tx: DbOrTx,
  team: Team,
  input: { start: PlainDate; weeks: number; goal: string },
  now: Date,
): Promise<Sprint> {
  const { nextSprintNumber } = await tx.team.update({
    where: { id: team.id },
    data: { nextSprintNumber: { increment: 1 } },
    select: { nextSprintNumber: true },
  });
  return tx.sprint.create({
    data: {
      workspaceId: team.workspaceId,
      teamId: team.id,
      number: nextSprintNumber - 1,
      goal: input.goal,
      startDate: asDate(input.start),
      endDate: asDate(sprintEndDate(input.start, input.weeks)),
      createdAt: now,
    },
  });
}

export async function createSprint(
  deps: Deps,
  userId: string,
  workspaceId: string,
  teamId: string,
  body: CreateSprintBody,
): Promise<SprintDto> {
  await requireWorkspaceManager(deps.db, workspaceId, userId);
  const now = deps.now();
  const team = await requireSprintTeam(deps.db, workspaceId, teamId, now);
  const today = instantToPlainDate(now, await workspaceZone(deps.db, workspaceId));
  const latest = await deps.db.sprint.findFirst({
    where: { teamId },
    orderBy: { endDate: "desc" },
  });
  // By default it follows the latest sprint, and never starts in the past.
  const start = body.startDate
    ? parsePlainDate(body.startDate)
    : latest
      ? maxDate(addDays(rangeOf(latest).end, 1), today)
      : today;
  const sprint = await deps.db.$transaction((tx) =>
    newSprint(tx, team, { start, weeks: body.weeks, goal: body.goal ?? "" }, now),
  );
  const [dto] = await sprintDtos(deps.db, team, [sprint], today);
  return dto!;
}

export async function updateSprint(
  deps: Deps,
  userId: string,
  workspaceId: string,
  teamId: string,
  sprintId: string,
  body: UpdateSprintBody,
): Promise<SprintDto> {
  await requireWorkspaceManager(deps.db, workspaceId, userId);
  const now = deps.now();
  const team = await requireSprintTeam(deps.db, workspaceId, teamId, now);
  const sprint = await loadSprint(deps.db, teamId, sprintId);
  if (sprint.status === "COMPLETED") {
    throw conflict("SPRINT_COMPLETED", "That sprint is finished.");
  }
  const range = rangeOf(sprint);
  if (sprint.status === "ACTIVE" && body.startDate !== undefined) {
    throw conflict("SPRINT_ACTIVE", "A running sprint keeps its start date.");
  }
  const start = body.startDate ? parsePlainDate(body.startDate) : range.start;
  const weeks = body.weeks ?? sprintWeeks(range);
  const updated = await deps.db.sprint.update({
    where: { id: sprintId },
    data: {
      ...(body.goal !== undefined && { goal: body.goal }),
      startDate: asDate(start),
      endDate: asDate(sprintEndDate(start, weeks)),
    },
  });
  const today = instantToPlainDate(now, await workspaceZone(deps.db, workspaceId));
  const [dto] = await sprintDtos(deps.db, team, [updated], today);
  return dto!;
}

export async function getSprint(
  deps: Deps,
  userId: string,
  workspaceId: string,
  teamId: string,
  sprintId: string,
): Promise<SprintDetail> {
  const me = await requireWorkspaceMember(deps.db, workspaceId, userId);
  const now = deps.now();
  const team = await requireSprintTeam(deps.db, workspaceId, teamId, now);
  return sprintDetail(deps.db, team, await loadSprint(deps.db, teamId, sprintId), me, now);
}

async function sprintDetail(
  db: DbOrTx,
  team: Team,
  sprint: Sprint,
  me: Parameters<typeof taskDtos>[2],
  now: Date,
): Promise<SprintDetail> {
  const zone = await workspaceZone(db, team.workspaceId);
  const today = instantToPlainDate(now, zone);
  const [dto] = await sprintDtos(db, team, [sprint], today);
  const tasks = await db.task.findMany({
    where: { sprintId: sprint.id },
    include: taskInclude,
    orderBy: [{ backlogRank: "asc" }, { number: "asc" }],
  });
  const entries = await db.sprintEntry.findMany({
    where: { sprintId: sprint.id },
    include: {
      task: { select: { status: true, completedAt: true, updatedAt: true, estimateMinutes: true } },
    },
  });
  const day = (d: Date) => instantToPlainDate(d, zone);
  const points =
    sprint.status === "PLANNED"
      ? []
      : burndown(
          rangeOf(sprint),
          entries.map((e) => ({
            estimateMinutes: e.estimateMinutes ?? e.task.estimateMinutes ?? 0,
            addedOn: day(e.addedAt),
            removedOn: e.removedAt
              ? day(e.removedAt)
              : e.task.status === "CANCELED"
                ? day(e.task.updatedAt)
                : null,
            doneOn: e.task.status === "DONE" && e.task.completedAt ? day(e.task.completedAt) : null,
          })),
          today,
        );
  return {
    sprint: dto!,
    tasks: await taskDtos(db, team.workspaceId, me, now, tasks),
    burndown: points,
  };
}

/** Takes a task out of its sprint (moved to another team, or taken out by a manager). */
export async function leaveSprint(
  tx: Prisma.TransactionClient,
  taskId: string,
  actorId: string,
  now: Date,
): Promise<void> {
  const task = await tx.task.findUniqueOrThrow({
    where: { id: taskId },
    select: { sprintId: true, sprint: { select: { number: true, status: true } } },
  });
  if (!task.sprintId || !task.sprint) return;
  if (task.sprint.status !== "COMPLETED") {
    await tx.sprintEntry.updateMany({
      where: { sprintId: task.sprintId, taskId, removedAt: null },
      data: { removedAt: now, outcome: "REMOVED" },
    });
  }
  await tx.task.update({ where: { id: taskId }, data: { sprintId: null } });
  await tx.taskEvent.create({
    data: {
      taskId,
      actorId,
      action: "sprint",
      note: `Taken out of Sprint ${task.sprint.number}`,
      createdAt: now,
    },
  });
}

async function joinSprint(
  tx: Prisma.TransactionClient,
  taskId: string,
  sprint: Sprint,
  actorId: string | null,
  now: Date,
  note: string,
): Promise<void> {
  await tx.task.update({ where: { id: taskId }, data: { sprintId: sprint.id } });
  await tx.sprintEntry.create({ data: { sprintId: sprint.id, taskId, addedAt: now } });
  await tx.taskEvent.create({ data: { taskId, actorId, action: "sprint", note, createdAt: now } });
}

export async function setSprintTasks(
  deps: Deps,
  userId: string,
  workspaceId: string,
  teamId: string,
  sprintId: string,
  body: SprintTasksBody,
): Promise<SprintDetail> {
  const me = await requireWorkspaceManager(deps.db, workspaceId, userId);
  const now = deps.now();
  const team = await requireSprintTeam(deps.db, workspaceId, teamId, now);
  const sprint = await loadSprint(deps.db, teamId, sprintId);
  if (sprint.status === "COMPLETED") {
    throw conflict("SPRINT_COMPLETED", "That sprint is finished.");
  }
  const add = [...new Set(body.add ?? [])];
  const remove = [...new Set(body.remove ?? [])].filter((id) => !add.includes(id));
  if (add.length > 0) {
    const found = await deps.db.task.count({
      where: { id: { in: add }, teamId, status: { in: [...OPEN_STATUSES] } },
    });
    if (found !== add.length) {
      throw notFound("TASK_NOT_FOUND", "Only this team's open tasks can go in its sprint.");
    }
    const already = await deps.db.task.count({ where: { sprintId } });
    if (already + add.length > MAX_SPRINT_TASKS) {
      throw new AppError(409, "SPRINT_FULL", `A sprint holds up to ${MAX_SPRINT_TASKS} tasks.`);
    }
  }
  await deps.db.$transaction(async (tx) => {
    for (const taskId of add) {
      const task = await tx.task.findUniqueOrThrow({
        where: { id: taskId },
        select: { sprintId: true },
      });
      if (task.sprintId === sprintId) continue;
      if (task.sprintId) await leaveSprint(tx, taskId, me.id, now);
      await joinSprint(tx, taskId, sprint, me.id, now, `Added to Sprint ${sprint.number}`);
    }
    for (const taskId of remove) {
      const task = await tx.task.findFirst({ where: { id: taskId, sprintId } });
      if (task) await leaveSprint(tx, taskId, me.id, now);
    }
  });
  return sprintDetail(deps.db, team, sprint, me, now);
}

export async function startSprint(
  deps: Deps,
  userId: string,
  workspaceId: string,
  teamId: string,
  sprintId: string,
): Promise<SprintDetail> {
  const me = await requireWorkspaceManager(deps.db, workspaceId, userId);
  const now = deps.now();
  const team = await requireSprintTeam(deps.db, workspaceId, teamId, now);
  const sprint = await loadSprint(deps.db, teamId, sprintId);
  if (sprint.status !== "PLANNED") {
    throw conflict("SPRINT_NOT_PLANNED", "Only a planned sprint can be started.");
  }
  const active = await deps.db.sprint.count({ where: { teamId, status: "ACTIVE" } });
  if (active > 0) {
    throw conflict("SPRINT_ALREADY_ACTIVE", "Finish the running sprint before starting another.");
  }
  // It starts today and keeps its length.
  const today = instantToPlainDate(now, await workspaceZone(deps.db, workspaceId));
  const started = await deps.db.sprint.update({
    where: { id: sprintId },
    data: {
      status: "ACTIVE",
      startedAt: now,
      startDate: asDate(today),
      endDate: asDate(sprintEndDate(today, sprintWeeks(rangeOf(sprint)))),
    },
  });
  return sprintDetail(deps.db, team, started, me, now);
}

/**
 * Finishes the running sprint: finished tasks count toward velocity, and
 * the rest are carried over into the next planned sprint (made, the same
 * length, if there isn't one). Nobody's task is marked as failed.
 */
export async function finishSprint(
  deps: Deps,
  userId: string,
  workspaceId: string,
  teamId: string,
  sprintId: string,
): Promise<SprintDetail> {
  const me = await requireWorkspaceManager(deps.db, workspaceId, userId);
  const now = deps.now();
  const team = await requireSprintTeam(deps.db, workspaceId, teamId, now);
  const sprint = await loadSprint(deps.db, teamId, sprintId);
  if (sprint.status !== "ACTIVE") {
    throw conflict("SPRINT_NOT_ACTIVE", "Only the running sprint can be finished.");
  }
  const today = instantToPlainDate(now, await workspaceZone(deps.db, workspaceId));
  const finished = await deps.db.$transaction(async (tx) => {
    const tasks = await tx.task.findMany({
      where: { sprintId },
      select: { id: true, status: true, estimateMinutes: true },
    });
    const open = tasks.filter((t) => (OPEN_STATUSES as readonly string[]).includes(t.status));
    let next: Sprint | null = null;
    if (open.length > 0) {
      next = await tx.sprint.findFirst({
        where: { teamId, status: "PLANNED" },
        orderBy: { number: "asc" },
      });
      if (!next) {
        const range = rangeOf(sprint);
        // The day after this one ends, or today if that's already past.
        const start = maxDate(addDays(range.end, 1), today);
        next = await newSprint(tx, team, { start, weeks: sprintWeeks(range), goal: "" }, now);
      }
    }
    for (const task of tasks) {
      const outcome =
        task.status === "DONE" ? "DONE" : task.status === "CANCELED" ? "REMOVED" : "CARRIED";
      await tx.sprintEntry.updateMany({
        where: { sprintId, taskId: task.id, removedAt: null },
        data: {
          outcome,
          estimateMinutes: task.estimateMinutes,
          ...(outcome !== "DONE" && { removedAt: now }),
        },
      });
      if (outcome === "CARRIED" && next) {
        await tx.task.update({
          where: { id: task.id },
          data: { carriedOverFrom: sprint.number },
        });
        await joinSprint(
          tx,
          task.id,
          next,
          me.id,
          now,
          `Carried over from Sprint ${sprint.number}`,
        );
      } else if (outcome === "REMOVED") {
        await tx.task.update({ where: { id: task.id }, data: { sprintId: null } });
      }
    }
    return tx.sprint.update({
      where: { id: sprintId },
      data: { status: "COMPLETED", completedAt: now },
    });
  });
  return sprintDetail(deps.db, team, finished, me, now);
}

/** Open tasks not in a running or planned sprint, top first. */
const backlogWhere = (teamId: string): Prisma.TaskWhereInput => ({
  teamId,
  status: { in: [...OPEN_STATUSES] },
  OR: [{ sprintId: null }, { sprint: { status: "COMPLETED" } }],
});

export async function backlog(
  deps: Deps,
  userId: string,
  workspaceId: string,
  teamId: string,
): Promise<Backlog> {
  const me = await requireWorkspaceMember(deps.db, workspaceId, userId);
  const now = deps.now();
  await requireSprintTeam(deps.db, workspaceId, teamId, now);
  const tasks = await deps.db.task.findMany({
    where: backlogWhere(teamId),
    include: taskInclude,
    orderBy: [{ backlogRank: "asc" }, { number: "asc" }],
    take: 500,
  });
  return { tasks: await taskDtos(deps.db, workspaceId, me, now, tasks) };
}

/** Moves a backlog task just above another (or to the bottom). */
export async function moveInBacklog(
  deps: Deps,
  userId: string,
  workspaceId: string,
  teamId: string,
  body: MoveInBacklogBody,
): Promise<Backlog> {
  await requireWorkspaceManager(deps.db, workspaceId, userId);
  const now = deps.now();
  await requireSprintTeam(deps.db, workspaceId, teamId, now);
  const where = backlogWhere(teamId);
  const task = await deps.db.task.findFirst({ where: { ...where, id: body.taskId } });
  if (!task) throw notFound("TASK_NOT_FOUND", "That task isn't in the backlog.");
  const others = { ...where, id: { not: body.taskId } };
  let rank: number;
  if (body.beforeTaskId) {
    const before = await deps.db.task.findFirst({ where: { ...others, id: body.beforeTaskId } });
    if (!before) throw notFound("TASK_NOT_FOUND", "That task isn't in the backlog.");
    const above = await deps.db.task.findFirst({
      where: {
        ...where,
        id: { notIn: [body.taskId, before.id] },
        backlogRank: { lt: before.backlogRank },
      },
      orderBy: { backlogRank: "desc" },
    });
    rank = rankBetween(above?.backlogRank ?? null, before.backlogRank);
  } else {
    const last = await deps.db.task.findFirst({ where: others, orderBy: { backlogRank: "desc" } });
    rank = rankBetween(last?.backlogRank ?? null, null);
  }
  await deps.db.task.update({ where: { id: task.id }, data: { backlogRank: rank } });
  return backlog(deps, userId, workspaceId, teamId);
}
