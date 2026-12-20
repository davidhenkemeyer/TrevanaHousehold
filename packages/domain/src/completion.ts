/**
 * Completion stats: how many of a person's chores got done, done on time,
 * or were missed, this week and this month, plus an optional monthly target
 * a parent sets ("Billy: 80%").
 *
 * Computed from history every time, never stored. Missing a chore never
 * costs XP or coins; these numbers are only something to aim at. Kids see
 * only their own; there's no ranking.
 */
import { type PlainDate, startOfWeekMonday } from "./calendar.js";
import type { ChoreStatus } from "./status.js";

/** How one occurrence counts. OPEN and IGNORED aren't counted. */
export type OccurrenceOutcome = "ON_TIME" | "DONE_LATE" | "MISSED" | "OPEN" | "IGNORED";

export interface CompletionInput {
  status: ChoreStatus;
  dueAt: Date;
  /** When it was first handed in; null if never. */
  firstSubmittedAt: Date | null;
}

/**
 * - ON_TIME: handed in by its deadline (and not rejected), the same test the
 *   streak uses, even if it's still waiting for review or was sent back.
 * - DONE_LATE: approved, but handed in after the deadline.
 * - MISSED: it expired undone, or the work was rejected.
 * - OPEN: still being worked on, or handed in late and not yet approved.
 * - IGNORED: canceled (withdrawn, so not anyone's miss).
 */
export function classifyOccurrence(i: CompletionInput): OccurrenceOutcome {
  if (i.status === "CANCELED") return "IGNORED";
  if (i.status === "EXPIRED" || i.status === "REJECTED") return "MISSED";
  if (i.firstSubmittedAt !== null && i.firstSubmittedAt.getTime() <= i.dueAt.getTime())
    return "ON_TIME";
  if (i.status === "APPROVED") return "DONE_LATE";
  return "OPEN";
}

export interface CompletionStats {
  onTime: number;
  doneLate: number;
  missed: number;
  /** Whole percent done (on time or late) of the settled ones; null if none are settled. */
  rate: number | null;
}

export function completionStats(outcomes: readonly OccurrenceOutcome[]): CompletionStats {
  let onTime = 0;
  let doneLate = 0;
  let missed = 0;
  for (const o of outcomes) {
    if (o === "ON_TIME") onTime++;
    else if (o === "DONE_LATE") doneLate++;
    else if (o === "MISSED") missed++;
  }
  const settled = onTime + doneLate + missed;
  return {
    onTime,
    doneLate,
    missed,
    rate: settled === 0 ? null : Math.floor(((onTime + doneLate) * 100) / settled),
  };
}

/** Which periods a chore's date falls in, relative to today: this week (Mon–Sun) and this month. */
export function periodsOf(date: PlainDate, today: PlainDate): { week: boolean; month: boolean } {
  return {
    week: startOfWeekMonday(date) === startOfWeekMonday(today) && date <= today,
    month: date.slice(0, 7) === today.slice(0, 7) && date <= today,
  };
}

/** A parent-set monthly target: whole percents, 50 to 100 in steps of 5. */
export const COMPLETION_TARGET_MIN = 50;
export const COMPLETION_TARGET_MAX = 100;
export const COMPLETION_TARGET_STEP = 5;

export function isValidCompletionTarget(value: number): boolean {
  return (
    Number.isInteger(value) &&
    value >= COMPLETION_TARGET_MIN &&
    value <= COMPLETION_TARGET_MAX &&
    value % COMPLETION_TARGET_STEP === 0
  );
}

/**
 * How many more chores done in a row would bring the rate up to the target:
 * the smallest n with (done + n) / (settled + n) >= target. 0 when it's met
 * (or nothing is settled yet); null when it can't be reached (a 100% target
 * after a miss).
 */
export function choresToTarget(stats: CompletionStats, target: number): number | null {
  const done = stats.onTime + stats.doneLate;
  const settled = done + stats.missed;
  if (settled === 0 || done * 100 >= target * settled) return 0;
  if (target >= 100) return null;
  // (done + n) * 100 >= target * (settled + n)  ⇔  n >= (target*settled - 100*done) / (100 - target)
  return Math.ceil((target * settled - 100 * done) / (100 - target));
}
