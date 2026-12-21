/**
 * The example goals people can start from (decided December 2026; see
 * docs/trevana-focus.md). Each is data: the goal's shape and defaults, the
 * questions the form asks, and a starter plan the person can edit. The AI
 * coach (a later stage) builds a plan around the person's own life instead.
 */
import { type PlainDate, type RecurrenceRule, addDays, toParts } from "@trevana/domain";
import type { GoalShape, GoalUnit } from "./goals.js";

export interface TemplatePlanItem {
  title: string;
  /** ONCE: a one-time step ("Book the exam"), on Today from the start until done. */
  freq: "DAILY" | "WEEKLY" | "ONCE";
  /** WEEKLY: weekdays, 0 (Sun) – 6 (Sat). */
  byWeekday?: number[];
  /** ONCE: done by this day (optional). */
  dueDate?: PlainDate | null;
  isKey: boolean;
  countsToward: boolean;
}

export interface GoalTemplate {
  id: string;
  title: string;
  /** One line under the title in the picker. */
  description: string;
  shape: GoalShape;
  unit: GoalUnit;
  /**
   * The target. For REACH goals with `targetIsChange`, it's added to where
   * you start (-15 for "lose 15 pounds"), since the start is yours to fill in.
   */
  targetValue: number;
  targetIsChange?: boolean;
  /** Where you start, when it's the same for everyone (savings start at 0). */
  startValue?: number;
  /** How long the goal runs; null for no end date. "endOfYear" ends it on December 31. */
  duration: { days: number } | "endOfYear" | null;
  /** The label for the start value the form asks for ("Your weight today"). */
  startLabel?: string;
  /** What to log, for the quick-log button ("Log weight"). */
  logLabel?: string;
  plan: TemplatePlanItem[];
}

const WEEKDAYS = [1, 2, 3, 4, 5];

export const GOAL_TEMPLATES: readonly GoalTemplate[] = [
  {
    id: "lose-15-lb",
    title: "Lose 15 pounds in the next 4 months",
    description: "About a pound a week, with a daily walk and a plan for meals.",
    shape: "REACH",
    unit: "lb",
    targetValue: -15,
    targetIsChange: true,
    duration: { days: 120 },
    startLabel: "Your weight today",
    logLabel: "Log weight",
    plan: [
      { title: "Weigh in and log it", freq: "DAILY", isKey: false, countsToward: false },
      { title: "Walk for 30 minutes", freq: "DAILY", isKey: true, countsToward: false },
      { title: "Plan tomorrow's meals", freq: "DAILY", isKey: false, countsToward: false },
    ],
  },
  {
    id: "work-out-3x",
    title: "Work out 3 times a week for the next 8 weeks",
    description: "Three workouts a week, on days that suit you.",
    shape: "TIMES_PER_WEEK",
    unit: "workouts",
    targetValue: 3,
    duration: { days: 56 },
    logLabel: "Log a workout",
    plan: [
      { title: "Work out", freq: "WEEKLY", byWeekday: [1, 3, 5], isKey: true, countsToward: true },
    ],
  },
  {
    id: "dining-under-100",
    title: "Spend under $100 a week on dining out",
    description: "Packed lunches on workdays and one planned treat night.",
    shape: "UNDER_LIMIT",
    unit: "usd",
    targetValue: 100,
    duration: null,
    logLabel: "Log spending",
    plan: [
      {
        title: "Pack a lunch",
        freq: "WEEKLY",
        byWeekday: WEEKDAYS,
        isKey: true,
        countsToward: false,
      },
      {
        title: "Plan this week's treat night",
        freq: "WEEKLY",
        byWeekday: [0],
        isKey: false,
        countsToward: false,
      },
    ],
  },
  {
    id: "read-12-books",
    title: "Read 12 books this year",
    description: "A book a month, with a little reading every day.",
    shape: "COUNT_UP",
    unit: "books",
    targetValue: 12,
    duration: "endOfYear",
    logLabel: "Finished a book",
    plan: [{ title: "Read for 20 minutes", freq: "DAILY", isKey: true, countsToward: false }],
  },
  {
    id: "5k-under-30",
    title: "Run a 5K in under 30 minutes by spring",
    description: "Three runs a week, building up to race pace.",
    shape: "MILESTONE",
    unit: "minutes",
    targetValue: 30,
    duration: { days: 120 },
    startLabel: "Your 5K time now, if you know it (minutes)",
    logLabel: "Log a 5K time",
    plan: [
      { title: "Easy run", freq: "WEEKLY", byWeekday: [2, 4], isKey: true, countsToward: false },
      { title: "Longer run", freq: "WEEKLY", byWeekday: [6], isKey: true, countsToward: false },
    ],
  },
  {
    id: "save-1500",
    title: "Save $1,500 for a vacation by summer",
    description: "A set amount moved to savings every week.",
    shape: "COUNT_UP",
    unit: "usd",
    targetValue: 1500,
    duration: { days: 180 },
    logLabel: "Log savings",
    plan: [
      {
        title: "Move money to savings",
        freq: "WEEKLY",
        byWeekday: [5],
        isKey: true,
        countsToward: false,
      },
      {
        title: "Check this week's spending",
        freq: "WEEKLY",
        byWeekday: [0],
        isKey: false,
        countsToward: false,
      },
    ],
  },
];

export function findTemplate(id: string): GoalTemplate | undefined {
  return GOAL_TEMPLATES.find((t) => t.id === id);
}

/** A template's end date for a goal starting on `startDate`. */
export function templateEndDate(template: GoalTemplate, startDate: PlainDate): PlainDate | null {
  if (template.duration === null) return null;
  if (template.duration === "endOfYear") {
    const { year } = toParts(startDate);
    return `${year}-12-31` as PlainDate;
  }
  return addDays(startDate, template.duration.days);
}

/** A template plan item's rule, starting on the goal's start date. */
export function templateRule(item: TemplatePlanItem, startDate: PlainDate): RecurrenceRule {
  if (item.freq === "ONCE") return { freq: "ONCE", startDate };
  return item.freq === "WEEKLY"
    ? { freq: "WEEKLY", startDate, byWeekday: item.byWeekday ?? [] }
    : { freq: "DAILY", startDate };
}
