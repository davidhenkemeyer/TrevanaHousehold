/**
 * The Sprints layer, which a team turns on (Team.sprintsEnabled, a Pro
 * feature). Turning it off hides sprints and the backlog; nothing is lost.
 *
 *   PLANNED    being filled from the backlog
 *   ACTIVE     running (at most one per team)
 *   COMPLETED  finished by a manager; unfinished tasks carried over
 *
 * Estimates are the tasks' hours (the same numbers as the workload view).
 * Burndown and velocity are computed from each sprint's entries, never
 * stored, and they're always the team's: never per person.
 *
 * Carry-over is without blame: unfinished tasks move to the next sprint with
 * a "carried over" note, never a "failed" label.
 */
import { type PlainDate, addDays, compareDates, daysBetween, minDate } from "@trevana/domain";
import { type DateRange, eachDay } from "./workload.js";

export const SPRINT_STATUSES = ["PLANNED", "ACTIVE", "COMPLETED"] as const;
export type SprintStatus = (typeof SPRINT_STATUSES)[number];

export const MIN_SPRINT_WEEKS = 1;
export const MAX_SPRINT_WEEKS = 4;
export const DEFAULT_SPRINT_WEEKS = 2;
export const MAX_SPRINT_GOAL_LENGTH = 200;
/** A sprint holds at most this many tasks. */
export const MAX_SPRINT_TASKS = 300;

export function isValidSprintWeeks(weeks: number): boolean {
  return Number.isInteger(weeks) && weeks >= MIN_SPRINT_WEEKS && weeks <= MAX_SPRINT_WEEKS;
}

/** The last day of a sprint that starts on `start` (sprints run whole weeks). */
export function sprintEndDate(start: PlainDate, weeks: number): PlainDate {
  return addDays(start, weeks * 7 - 1);
}

export function sprintWeeks(range: DateRange): number {
  return Math.round((daysBetween(range.start, range.end) + 1) / 7);
}

/** The sprint's last day has passed (it's waiting for a manager to finish it). */
export function sprintEnded(range: DateRange, today: PlainDate): boolean {
  return compareDates(today, range.end) > 0;
}

/** One task's time in a sprint, as dates in the workspace's time zone. */
export interface BurndownEntry {
  estimateMinutes: number;
  addedOn: PlainDate;
  /** When it left the sprint (removed, or carried over), or null. */
  removedOn: PlainDate | null;
  /** When it was finished, or null if it isn't. */
  doneOn: PlainDate | null;
}

export interface BurndownPoint {
  date: PlainDate;
  /** Hours (minutes) still to do at the end of the day; null for days still to come. */
  remainingMinutes: number | null;
  /** Everything in the sprint that day; null for days still to come. */
  scopeMinutes: number | null;
  /** The straight line from the first day's scope to zero on the last day. */
  idealMinutes: number;
}

/**
 * Remaining work at the end of each day. A task counts from the day it's
 * added until the day it leaves; it stops counting as remaining the day it's
 * done.
 */
export function burndown(
  range: DateRange,
  entries: readonly BurndownEntry[],
  today: PlainDate,
): BurndownPoint[] {
  const inScope = (e: BurndownEntry, d: PlainDate) =>
    compareDates(e.addedOn, d) <= 0 && (e.removedOn === null || compareDates(e.removedOn, d) > 0);
  const scopeOn = (d: PlainDate) =>
    entries.filter((e) => inScope(e, d)).reduce((sum, e) => sum + e.estimateMinutes, 0);
  const remainingOn = (d: PlainDate) =>
    entries
      .filter((e) => inScope(e, d) && (e.doneOn === null || compareDates(e.doneOn, d) > 0))
      .reduce((sum, e) => sum + e.estimateMinutes, 0);

  const days = eachDay(range);
  const start = scopeOn(range.start);
  const last = minDate(today, range.end);
  return days.map((date, i) => {
    const known = compareDates(date, last) <= 0;
    return {
      date,
      remainingMinutes: known ? remainingOn(date) : null,
      scopeMinutes: known ? scopeOn(date) : null,
      idealMinutes: days.length === 1 ? 0 : Math.round(start * (1 - i / (days.length - 1))),
    };
  });
}

export interface VelocitySprint {
  number: number;
  /** Estimated hours (minutes) of the tasks finished in the sprint. */
  completedMinutes: number;
}

/** The team's finished hours per sprint, and the average of the last three. */
export function velocity(sprints: readonly VelocitySprint[]): {
  sprints: VelocitySprint[];
  averageMinutes: number | null;
} {
  const ordered = [...sprints].sort((a, b) => a.number - b.number);
  const recent = ordered.slice(-3);
  return {
    sprints: ordered,
    averageMinutes:
      recent.length === 0
        ? null
        : Math.round(recent.reduce((s, x) => s + x.completedMinutes, 0) / recent.length),
  };
}

export type CapacityFit = "FITS" | "TIGHT" | "OVER";
/** Above this share of capacity, a sprint is tight. */
export const TIGHT_SHARE = 0.85;

/** Whether the planned hours fit the team's hours for the sprint. */
export function capacityFit(plannedMinutes: number, capacityMinutes: number): CapacityFit {
  if (plannedMinutes > capacityMinutes) return "OVER";
  if (plannedMinutes > capacityMinutes * TIGHT_SHARE) return "TIGHT";
  return "FITS";
}

/** Backlog order: a lower rank is nearer the top. The gap between new tasks. */
export const RANK_STEP = 1024;

/** A rank between two neighbors (null: no neighbor on that side). */
export function rankBetween(before: number | null, after: number | null): number {
  if (before === null && after === null) return 0;
  if (before === null) return after! - RANK_STEP;
  if (after === null) return before + RANK_STEP;
  return (before + after) / 2;
}
