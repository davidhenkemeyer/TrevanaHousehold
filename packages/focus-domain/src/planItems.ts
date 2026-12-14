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
 */
import {
  type PlainDate,
  type RecurrenceRule,
  addDays,
  compareDates,
  occurrencesBetween,
  occursOn,
  validateRecurrenceRule,
} from "@trevana/domain";

export const MAX_PLAN_ITEMS = 12;
export const MAX_PLAN_ITEM_TITLE_LENGTH = 100;

/** The frequencies a plan item may use (plans are about routines, not one-offs). */
export const PLAN_FREQUENCIES = ["DAILY", "WEEKLY", "MONTHLY"] as const;

export interface PlanItemSpec {
  id: string;
  goalId: string;
  title: string;
  recurrence: RecurrenceRule;
  isKey: boolean;
  /** Checking it off logs 1 toward the goal (a workout, a day). */
  countsToward: boolean;
  sortOrder: number;
}

/** Problems with an item's title or rule (empty when it's fine). */
export function validatePlanItem(item: Pick<PlanItemSpec, "title" | "recurrence">): string[] {
  const problems: string[] = [];
  const title = item.title.trim();
  if (!title) problems.push("Give the step a name.");
  if (title.length > MAX_PLAN_ITEM_TITLE_LENGTH) {
    problems.push(`Keep the name under ${MAX_PLAN_ITEM_TITLE_LENGTH} characters.`);
  }
  if (!(PLAN_FREQUENCIES as readonly string[]).includes(item.recurrence.freq)) {
    problems.push("Steps repeat daily, weekly, or monthly.");
  }
  problems.push(...validateRecurrenceRule(item.recurrence));
  return problems;
}

/** The items due on `date`, in plan order. */
export function itemsDueOn<T extends PlanItemSpec>(items: readonly T[], date: PlainDate): T[] {
  return items
    .filter((item) => occursOn(item.recurrence, date))
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

/** Every date in [from, to] each item is due on, keyed by item id. */
export function dueDatesBetween(
  items: readonly PlanItemSpec[],
  from: PlainDate,
  to: PlainDate,
): Map<string, Set<PlainDate>> {
  const result = new Map<string, Set<PlainDate>>();
  if (compareDates(from, to) > 0) return result;
  for (const item of items)
    result.set(item.id, new Set(occurrencesBetween(item.recurrence, from, to)));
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
