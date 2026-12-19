/**
 * Workload and time off: each person's planned hours against their capacity,
 * week by week (Family's week view, scaled up for work).
 *
 * Capacity: a person's weekly capacity spread over Monday to Friday, one
 * fifth a day, counted from today (days already gone this week don't count).
 * A day off removes that day's share; days off on a weekend change nothing.
 * Time off is only dates ("Away"): no reason is recorded.
 *
 * Planned: each open task's remaining hours (its estimate, less the time
 * logged on it when time tracking is on, never below zero), split evenly
 * between its assignees and placed in the week it's due. Overdue work counts
 * in this week. Undated work in the active sprint is spread over the
 * sprint's remaining workdays (so each week gets its share of them); other
 * undated work is "unscheduled". Unassigned and
 * unestimated tasks plan nothing.
 *
 * It shows planned hours, never performance: nobody is ranked or scored.
 */
import {
  type PlainDate,
  addDays,
  compareDates,
  daysBetween,
  maxDate,
  startOfWeekMonday,
  weekdayOf,
} from "@trevana/domain";

/** Weeks the workload view shows by default, and at most. */
export const WORKLOAD_WEEKS = 4;
export const MAX_WORKLOAD_WEEKS = 8;
/** One time-off entry covers at most this many days. */
export const MAX_TIME_OFF_DAYS = 90;

/** A run of calendar days, both ends included. */
export interface DateRange {
  start: PlainDate;
  end: PlainDate;
}

export function isWorkday(date: PlainDate): boolean {
  const day = weekdayOf(date);
  return day >= 1 && day <= 5;
}

export function isAway(date: PlainDate, timeOff: readonly DateRange[]): boolean {
  return timeOff.some((r) => compareDates(r.start, date) <= 0 && compareDates(date, r.end) <= 0);
}

/** Whether a time-off range is acceptable: in order, and not too long. */
export function isValidTimeOff(range: DateRange): boolean {
  const days = daysBetween(range.start, range.end) + 1;
  return days >= 1 && days <= MAX_TIME_OFF_DAYS;
}

/** Each day from start to end, both included. */
export function eachDay(range: DateRange): PlainDate[] {
  const days: PlainDate[] = [];
  for (let d = range.start; compareDates(d, range.end) <= 0; d = addDays(d, 1)) days.push(d);
  return days;
}

/** Minutes a person can work over a range: one fifth of the week per workday they're not away. */
export function capacityForDays(
  weeklyMinutes: number,
  range: DateRange,
  timeOff: readonly DateRange[],
): number {
  const workdays = eachDay(range).filter((d) => isWorkday(d) && !isAway(d, timeOff)).length;
  return Math.round((weeklyMinutes / 5) * workdays);
}

/** Workdays someone is away within a range. */
export function awayWorkdays(range: DateRange, timeOff: readonly DateRange[]): number {
  return eachDay(range).filter((d) => isWorkday(d) && isAway(d, timeOff)).length;
}

/** The weeks shown, Monday to Sunday, starting with this week. */
export function workloadWeeks(today: PlainDate, count: number): DateRange[] {
  const first = startOfWeekMonday(today);
  return Array.from({ length: count }, (_, i) => ({
    start: addDays(first, i * 7),
    end: addDays(first, i * 7 + 6),
  }));
}

export interface WorkloadTask {
  estimateMinutes: number | null;
  /** Time logged on the task (0 when time tracking is off). */
  loggedMinutes: number;
  /** The due date in the workspace's time zone, or null. */
  dueDate: PlainDate | null;
  assigneeIds: readonly string[];
  /** The dates of the active sprint it's in, or null. */
  sprint: DateRange | null;
}

export interface WorkloadMember {
  id: string;
  weeklyCapacityMinutes: number;
  timeOff: readonly DateRange[];
}

export interface WorkloadCell {
  plannedMinutes: number;
  capacityMinutes: number;
  /** Workdays the person is away this week. */
  awayDays: number;
}

export interface WorkloadRow {
  memberId: string;
  weeks: WorkloadCell[];
  /** Undated work outside a sprint. */
  unscheduledMinutes: number;
}

export interface WorkloadPlan {
  weeks: DateRange[];
  rows: WorkloadRow[];
}

/** What's left of a task's estimate. */
export function remainingMinutes(task: Pick<WorkloadTask, "estimateMinutes" | "loggedMinutes">) {
  if (task.estimateMinutes === null) return 0;
  return Math.max(0, task.estimateMinutes - task.loggedMinutes);
}

/**
 * Where a task's hours go: a share for each shown week (summing to 1, or
 * less when part of a sprint lies beyond the view), or "unscheduled".
 */
function sharesFor(
  task: WorkloadTask,
  weeks: readonly DateRange[],
  today: PlainDate,
): Map<number, number> | "unscheduled" {
  const inWeek = (date: PlainDate) =>
    weeks.findIndex((w) => compareDates(w.start, date) <= 0 && compareDates(date, w.end) <= 0);
  if (task.dueDate !== null) {
    if (compareDates(task.dueDate, today) < 0) return new Map([[0, 1]]);
    const i = inWeek(task.dueDate);
    return i === -1 ? new Map() : new Map([[i, 1]]);
  }
  const sprint = task.sprint;
  if (!sprint) return "unscheduled";
  const from = maxDate(sprint.start, today);
  // The sprint has ended, or has no workdays left: it's all due now.
  const days = compareDates(from, sprint.end) > 0 ? [] : eachDay({ start: from, end: sprint.end });
  const workdays = days.filter(isWorkday);
  if (workdays.length === 0) return new Map([[0, 1]]);
  const shares = new Map<number, number>();
  for (const day of workdays) {
    const i = inWeek(day);
    if (i !== -1) shares.set(i, (shares.get(i) ?? 0) + 1 / workdays.length);
  }
  return shares;
}

export function planWorkload(input: {
  members: readonly WorkloadMember[];
  tasks: readonly WorkloadTask[];
  today: PlainDate;
  weeks?: number;
}): WorkloadPlan {
  const weeks = workloadWeeks(input.today, input.weeks ?? WORKLOAD_WEEKS);
  const rows = new Map<string, WorkloadRow>(
    input.members.map((m) => [
      m.id,
      {
        memberId: m.id,
        weeks: weeks.map((w) => {
          // This week counts from today: the days already gone are no use for planning.
          const left = { start: maxDate(w.start, input.today), end: w.end };
          return {
            plannedMinutes: 0,
            capacityMinutes: capacityForDays(m.weeklyCapacityMinutes, left, m.timeOff),
            awayDays: awayWorkdays(left, m.timeOff),
          };
        }),
        unscheduledMinutes: 0,
      },
    ]),
  );
  for (const task of input.tasks) {
    const remaining = remainingMinutes(task);
    const people = task.assigneeIds.filter((id) => rows.has(id));
    if (remaining === 0 || people.length === 0) continue;
    const share = remaining / people.length;
    const where = sharesFor(task, weeks, input.today);
    for (const id of people) {
      const row = rows.get(id)!;
      if (where === "unscheduled") row.unscheduledMinutes += share;
      else for (const [i, part] of where) row.weeks[i]!.plannedMinutes += share * part;
    }
  }
  return {
    weeks,
    rows: [...rows.values()].map((r) => ({
      ...r,
      unscheduledMinutes: Math.round(r.unscheduledMinutes),
      weeks: r.weeks.map((c) => ({ ...c, plannedMinutes: Math.round(c.plannedMinutes) })),
    })),
  };
}

/** More planned than there's time for. */
export function isOverloaded(cell: Pick<WorkloadCell, "plannedMinutes" | "capacityMinutes">) {
  return cell.plannedMinutes > cell.capacityMinutes;
}
