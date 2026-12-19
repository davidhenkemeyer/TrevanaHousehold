/**
 * Workload and time off (Trevana Team, Pro). The math is planWorkload() in
 * @trevana/team-domain (workload.ts); this loads its inputs.
 *
 * Everyone in the workspace can see the workload: it shows planned hours
 * against capacity, for planning, never performance. Time off is only dates
 * ("Away", no reason). A person adds and removes their own; a manager can do
 * it for anyone.
 */
import { type PlainDate, addDays, instantToPlainDate, parsePlainDate } from "@trevana/domain";
import type {
  CreateTimeOffBody,
  TimeOff as TimeOffDto,
  TimeOffList,
  Workload,
  WorkloadQuery,
} from "@trevana/team-contracts";
import {
  type DateRange,
  type WorkspaceRole,
  WORKLOAD_WEEKS,
  canManage,
  isOverloaded,
  isValidTimeOff,
  planWorkload,
} from "@trevana/team-domain";
import type { Deps } from "../../deps.js";
import { badRequest, forbidden, notFound } from "../../errors.js";
import { requireActiveMembers, requireWorkspaceMember } from "./access.js";
import { requireTeamPro } from "./plans.js";
import { dateOnly, loggedMinutes, toTimeOffDto } from "./views.js";

const asDate = (day: string) => new Date(`${day}T00:00:00Z`);
const rangeOf = (r: { startDate: Date; endDate: Date }): DateRange => ({
  start: parsePlainDate(dateOnly(r.startDate)),
  end: parsePlainDate(dateOnly(r.endDate)),
});

export async function workload(
  deps: Deps,
  userId: string,
  workspaceId: string,
  query: WorkloadQuery,
): Promise<Workload> {
  await requireWorkspaceMember(deps.db, workspaceId, userId);
  const now = deps.now();
  await requireTeamPro(deps.db, workspaceId, now, "workload");
  const workspace = await deps.db.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
  const today = instantToPlainDate(now, workspace.timeZone);
  const weekCount = Number(query.weeks ?? WORKLOAD_WEEKS);

  if (query.teamId) {
    const team = await deps.db.team.findFirst({
      where: { id: query.teamId, workspaceId, archivedAt: null },
    });
    if (!team) throw notFound("TEAM_NOT_FOUND", "Team not found.");
  }
  const members = await deps.db.workspaceMember.findMany({
    where: {
      workspaceId,
      active: true,
      ...(query.teamId && { teams: { some: { teamId: query.teamId } } }),
    },
    orderBy: { createdAt: "asc" },
  });
  const memberIds = members.map((m) => m.id);
  const timeOff = await deps.db.timeOff.findMany({
    where: { workspaceId, memberId: { in: memberIds }, endDate: { gte: asDate(today) } },
    orderBy: { startDate: "asc" },
  });
  const tasks = await deps.db.task.findMany({
    where: {
      workspaceId,
      status: { in: ["OPEN", "IN_PROGRESS"] },
      estimateMinutes: { not: null },
      assignees: { some: { memberId: { in: memberIds } } },
      ...(query.teamId && { teamId: query.teamId }),
    },
    select: {
      id: true,
      estimateMinutes: true,
      dueAt: true,
      assignees: { select: { memberId: true } },
      // Only a running sprint, of a team that still uses Sprints, spreads undated work.
      sprint: {
        select: {
          status: true,
          startDate: true,
          endDate: true,
          team: { select: { sprintsEnabled: true } },
        },
      },
    },
    take: 2000,
  });
  const logged = workspace.timeTracking
    ? await loggedMinutes(
        deps.db,
        tasks.map((t) => t.id),
      )
    : new Map<string, number>();

  const plan = planWorkload({
    today,
    weeks: weekCount,
    members: members.map((m) => ({
      id: m.id,
      weeklyCapacityMinutes: m.weeklyCapacityMinutes,
      timeOff: timeOff.filter((t) => t.memberId === m.id).map(rangeOf),
    })),
    tasks: tasks.map((t) => ({
      estimateMinutes: t.estimateMinutes,
      loggedMinutes: logged.get(t.id) ?? 0,
      dueDate: t.dueAt ? instantToPlainDate(t.dueAt, workspace.timeZone) : null,
      assigneeIds: t.assignees.map((a) => a.memberId),
      sprint:
        t.sprint && t.sprint.status === "ACTIVE" && t.sprint.team.sprintsEnabled
          ? rangeOf(t.sprint)
          : null,
    })),
  });
  const lastDay: PlainDate = plan.weeks.at(-1)?.end ?? addDays(today, 6);
  return {
    weeks: plan.weeks,
    people: plan.rows.map((r) => ({
      memberId: r.memberId,
      unscheduledMinutes: r.unscheduledMinutes,
      weeks: r.weeks.map((c) => ({ ...c, overloaded: isOverloaded(c) })),
    })),
    timeOff: timeOff.filter((t) => dateOnly(t.startDate) <= lastDay).map(toTimeOffDto),
  };
}

/** Upcoming and current time off for everyone in the workspace. */
export async function listTimeOff(
  deps: Deps,
  userId: string,
  workspaceId: string,
): Promise<TimeOffList> {
  await requireWorkspaceMember(deps.db, workspaceId, userId);
  const now = deps.now();
  await requireTeamPro(deps.db, workspaceId, now, "workload");
  const workspace = await deps.db.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
  const rows = await deps.db.timeOff.findMany({
    where: {
      workspaceId,
      endDate: { gte: asDate(instantToPlainDate(now, workspace.timeZone)) },
      member: { active: true },
    },
    orderBy: { startDate: "asc" },
    take: 500,
  });
  return { timeOff: rows.map(toTimeOffDto) };
}

export async function addTimeOff(
  deps: Deps,
  userId: string,
  workspaceId: string,
  body: CreateTimeOffBody,
): Promise<TimeOffDto> {
  const me = await requireWorkspaceMember(deps.db, workspaceId, userId);
  const now = deps.now();
  await requireTeamPro(deps.db, workspaceId, now, "workload");
  if (body.memberId !== me.id && !canManage(me.role as WorkspaceRole)) {
    throw forbidden("MANAGER_REQUIRED", "Only a manager can add time off for someone else.");
  }
  await requireActiveMembers(deps.db, workspaceId, [body.memberId]);
  const range = { start: parsePlainDate(body.startDate), end: parsePlainDate(body.endDate) };
  if (!isValidTimeOff(range)) {
    throw badRequest(
      "INVALID_TIME_OFF",
      "Time off needs an end on or after its start, and up to 90 days at a time.",
    );
  }
  const row = await deps.db.timeOff.create({
    data: {
      workspaceId,
      memberId: body.memberId,
      startDate: asDate(range.start),
      endDate: asDate(range.end),
      createdById: me.id,
      createdAt: now,
    },
  });
  return toTimeOffDto(row);
}

/** Removing time off is always allowed (even without Pro): it only ever gives time back. */
export async function removeTimeOff(
  deps: Deps,
  userId: string,
  workspaceId: string,
  timeOffId: string,
): Promise<void> {
  const me = await requireWorkspaceMember(deps.db, workspaceId, userId);
  const row = await deps.db.timeOff.findFirst({ where: { id: timeOffId, workspaceId } });
  if (!row) throw notFound("TIME_OFF_NOT_FOUND", "Time off not found.");
  if (row.memberId !== me.id && !canManage(me.role as WorkspaceRole)) {
    throw forbidden("MANAGER_REQUIRED", "Only a manager can remove someone else's time off.");
  }
  await deps.db.timeOff.delete({ where: { id: row.id } });
}
