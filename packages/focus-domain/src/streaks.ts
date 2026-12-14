/**
 * Streaks, computed from history and never stored (like Family's).
 *
 * A goal's day counts when its key item was done (all key items, if there are
 * several; any item, if none is marked key). Days with nothing due neither
 * count nor break a streak. Today never breaks a streak: it isn't over yet.
 *
 * There are two kinds: one per goal, and an overall one, where a day counts
 * when every active goal with something due that day was done.
 *
 * Freezes are earned, never sold: 1 for every 7 days counted in a row, up to
 * 2. A missed day uses one up instead of breaking the streak.
 */
import { type PlainDate, addDays, compareDates, maxDate, minDate } from "@trevana/domain";
import { type PlanItemSpec, dueDatesBetween } from "./planItems.js";

export const FREEZE_EVERY_DAYS = 7;
export const MAX_FREEZES = 2;
/** How far back streaks look. */
export const STREAK_HISTORY_DAYS = 400;

export type DayResult = "DONE" | "MISSED" | "NONE";

export interface Streak {
  /** Days counted in the current run (frozen days don't add to it). */
  current: number;
  /** The longest run so far. */
  best: number;
  /** Freezes ready to use. */
  freezes: number;
  /** Whether today already counts. */
  doneToday: boolean;
}

export const EMPTY_STREAK: Streak = { current: 0, best: 0, freezes: 0, doneToday: false };

/** A streak from day results in date order, ending with today. */
export function streakFrom(
  days: readonly { date: PlainDate; result: DayResult }[],
  today: PlainDate,
): Streak {
  let current = 0;
  let best = 0;
  let freezes = 0;
  let towardFreeze = 0;
  let doneToday = false;
  for (const { date, result } of days) {
    if (result === "NONE") continue;
    if (result === "MISSED") {
      if (date === today) continue; // still time
      if (freezes > 0) freezes -= 1;
      else {
        current = 0;
        towardFreeze = 0;
      }
      continue;
    }
    current += 1;
    best = Math.max(best, current);
    if (date === today) doneToday = true;
    towardFreeze += 1;
    if (towardFreeze === FREEZE_EVERY_DAYS) {
      towardFreeze = 0;
      freezes = Math.min(MAX_FREEZES, freezes + 1);
    }
  }
  return { current, best, freezes, doneToday };
}

export interface StreakGoal {
  id: string;
  startDate: PlainDate;
  endDate: PlainDate | null;
  /** Only active goals count toward the overall streak. */
  active: boolean;
}

export interface CheckInFact {
  planItemId: string;
  date: PlainDate;
}

/** One goal's result for one day. */
function dayResult(
  items: readonly PlanItemSpec[],
  due: Map<string, Set<PlainDate>>,
  done: Set<string>,
  date: PlainDate,
): DayResult {
  const dueToday = items.filter((i) => due.get(i.id)?.has(date));
  if (dueToday.length === 0) return "NONE";
  const keys = dueToday.filter((i) => i.isKey);
  const ok =
    keys.length > 0
      ? keys.every((i) => done.has(`${i.id}|${date}`))
      : dueToday.some((i) => done.has(`${i.id}|${date}`));
  return ok ? "DONE" : "MISSED";
}

/** Each goal's streak, and the overall one. */
export function computeStreaks(
  goals: readonly StreakGoal[],
  items: readonly PlanItemSpec[],
  checkIns: readonly CheckInFact[],
  today: PlainDate,
): { overall: Streak; byGoal: Map<string, Streak> } {
  const byGoal = new Map<string, Streak>();
  if (goals.length === 0) return { overall: EMPTY_STREAK, byGoal };
  const earliest = addDays(today, -STREAK_HISTORY_DAYS);
  const from = maxDate(
    earliest,
    goals.map((g) => g.startDate).reduce((a, b) => (compareDates(a, b) <= 0 ? a : b)),
  );
  const done = new Set(checkIns.map((c) => `${c.planItemId}|${c.date}`));
  const due = dueDatesBetween(items, from, today);

  const itemsOf = new Map(goals.map((g) => [g.id, items.filter((i) => i.goalId === g.id)]));
  const results = new Map<string, { date: PlainDate; result: DayResult }[]>();
  const overall: { date: PlainDate; result: DayResult }[] = [];
  for (let date = from; compareDates(date, today) <= 0; date = addDays(date, 1)) {
    let day: DayResult = "NONE";
    for (const goal of goals) {
      const inRange =
        compareDates(date, goal.startDate) >= 0 &&
        (goal.endDate === null || compareDates(date, goal.endDate) <= 0);
      const result = inRange ? dayResult(itemsOf.get(goal.id) ?? [], due, done, date) : "NONE";
      const list = results.get(goal.id) ?? [];
      list.push({ date, result });
      results.set(goal.id, list);
      if (goal.active && result !== "NONE" && day !== "MISSED") day = result;
    }
    overall.push({ date, result: day });
  }
  for (const goal of goals) byGoal.set(goal.id, streakFrom(results.get(goal.id) ?? [], today));
  return { overall: streakFrom(overall, today), byGoal };
}

/** The window streaks need check-ins for. */
export function streakWindow(
  today: PlainDate,
  earliestStart: PlainDate,
): { from: PlainDate; to: PlainDate } {
  return {
    from: maxDate(addDays(today, -STREAK_HISTORY_DAYS), minDate(earliestStart, today)),
    to: today,
  };
}
