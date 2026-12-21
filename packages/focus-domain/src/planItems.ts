/**
 * A goal's plan: the recurring things you do for it ("walk 30 minutes every
 * day", "work out Mon, Wed, Fri"). Each item repeats on a recurrence rule
 * from @trevana/domain, and Today is just the items due that day.
 *
 * One item per goal can be the "key" item: doing it makes the day count for
 * the streak (the minimum day). An item can also count toward the goal:
 * checking it off logs one session or one day, so a workout goal's progress
 * follows its check-offs.
 *
 * Removing an item that has history ends its rule the day before, so past
 * days and streaks stay as they were.
 *
 * A one-off step ("Book the exam", freq ONCE) is different: it shows on
 * Today every day from its start until it's checked off, optionally by a due
 * date (then "overdue", never a penalty). It's never the key step, never
 * counts toward the goal, and never touches streaks: it isn't a routine.
 */
import {
  type PlainDate,
  type RecurrenceRule,
  addDays,
  compareDates,
  formatShortDate,
  describeRecurrence,
  occurrencesBetween,
  occursOn,
  validateRecurrenceRule,
} from "@trevana/domain";

export const MAX_PLAN_ITEMS = 12;
export const MAX_PLAN_ITEM_TITLE_LENGTH = 100;

/** The frequencies a plan item may use: routines, plus ONCE for a one-off step. */
export const PLAN_FREQUENCIES = ["ONCE", "DAILY", "WEEKLY", "MONTHLY"] as const;

export interface PlanItemSpec {
  id: string;
  goalId: string;
  title: string;
  recurrence: RecurrenceRule;
  isKey: boolean;
  /** Checking it off logs 1 toward the goal (a workout, a day). */
  countsToward: boolean;
  sortOrder: number;
  /** One-off steps only: done by this day (optional). */
  dueDate?: PlainDate | null;
}

/** When each one-off step was checked off, by item id. */
export type OneOffDoneOn = ReadonlyMap<string, PlainDate>;

export function isOneOff(item: { recurrence: RecurrenceRule }): boolean {
  return item.recurrence.freq === "ONCE";
}

/** Problems with an item's title, rule, and one-off settings (empty when it's fine). */
export function validatePlanItem(
  item: Pick<PlanItemSpec, "title" | "recurrence"> &
    Partial<Pick<PlanItemSpec, "isKey" | "countsToward" | "dueDate">>,
): string[] {
  const problems: string[] = [];
  const title = item.title.trim();
  if (!title) problems.push("Give the step a name.");
  if (title.length > MAX_PLAN_ITEM_TITLE_LENGTH) {
    problems.push(`Keep the name under ${MAX_PLAN_ITEM_TITLE_LENGTH} characters.`);
  }
  if (!(PLAN_FREQUENCIES as readonly string[]).includes(item.recurrence.freq)) {
    problems.push("Steps repeat daily, weekly, or monthly, or happen once.");
  }
  problems.push(...validateRecurrenceRule(item.recurrence));
  if (isOneOff(item)) {
    if (item.isKey) problems.push("A one-time step can't be the key step.");
    if (item.countsToward) problems.push("A one-time step can't count toward the goal.");
    if (item.dueDate && compareDates(item.dueDate, item.recurrence.startDate as PlainDate) < 0) {
      problems.push("Pick a due date on or after the step starts.");
    }
  } else if (item.dueDate) {
    problems.push("Only one-time steps have a due date.");
  }
  return problems;
}

/**
 * The items due on `date`, in plan order. A one-off is due every day from its
 * start until the day it was checked off (`oneOffDoneOn`), then gone.
 */
export function itemsDueOn<T extends PlanItemSpec>(
  items: readonly T[],
  date: PlainDate,
  oneOffDoneOn: OneOffDoneOn = new Map(),
): T[] {
  return items
    .filter((item) => {
      if (!isOneOff(item)) return occursOn(item.recurrence, date);
      if (compareDates(date, item.recurrence.startDate as PlainDate) < 0) return false;
      const done = oneOffDoneOn.get(item.id);
      return !done || compareDates(date, done) <= 0;
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

/** A one-off's deadline on `date`: its due date, and whether that has passed. */
export function oneOffState(
  item: Pick<PlanItemSpec, "dueDate">,
  date: PlainDate,
): { dueDate: PlainDate | null; overdue: boolean } {
  const dueDate = item.dueDate ?? null;
  return { dueDate, overdue: dueDate !== null && compareDates(date, dueDate) > 0 };
}

/** A step as a line in the daily email: "Book the exam (by Jan 10)", "(overdue)" once past. */
export function stepLine(
  item: Pick<PlanItemSpec, "title" | "recurrence" | "dueDate">,
  date: PlainDate,
): string {
  if (!isOneOff(item)) return item.title;
  const { dueDate, overdue } = oneOffState(item, date);
  if (!dueDate) return item.title;
  return overdue ? `${item.title} (overdue)` : `${item.title} (by ${formatShortDate(dueDate)})`;
}

/** How a step's schedule reads: "Every day", "Mon, Wed, Fri", "Once, by Jan 10", "Once". */
export function describeStep(rule: RecurrenceRule, dueDate: PlainDate | null = null): string {
  if (rule.freq !== "ONCE") return describeRecurrence(rule);
  return dueDate ? `Once, by ${formatShortDate(dueDate)}` : "Once";
}

/** Every date in [from, to] each repeating item is due on, keyed by item id (one-offs aren't routines, so streaks skip them). */
export function dueDatesBetween(
  items: readonly PlanItemSpec[],
  from: PlainDate,
  to: PlainDate,
): Map<string, Set<PlainDate>> {
  const result = new Map<string, Set<PlainDate>>();
  if (compareDates(from, to) > 0) return result;
  for (const item of items) {
    if (isOneOff(item)) continue;
    result.set(item.id, new Set(occurrencesBetween(item.recurrence, from, to)));
  }
  return result;
}

/**
 * The rule that retires an item from `today` on, keeping its past: it ends
 * yesterday. Null when the item never started (delete it outright instead).
 */
export function retiredRule(rule: RecurrenceRule, today: PlainDate): RecurrenceRule | null {
  const yesterday = addDays(today, -1);
  if (compareDates(rule.startDate as PlainDate, yesterday) > 0) return null;
  if (rule.endDate && compareDates(rule.endDate as PlainDate, yesterday) <= 0) return rule;
  return { ...rule, endDate: yesterday };
}
