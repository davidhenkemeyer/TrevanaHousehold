/**
 * Trevana Focus goals: their shapes, units, statuses, and validation.
 *
 * A goal is always ONE goal with ONE measure. Its shape decides how progress
 * is measured (progress.ts), so it's fixed when the goal is created:
 *
 *   REACH           get a number from start to target by a date: a weight, a
 *                   balance. Lower or higher, depending on start vs target.
 *   TIMES_PER_WEEK  do something N times a week ("work out 3 times a week").
 *   UNDER_LIMIT     keep a weekly total under a limit ("under $100 a week").
 *   DAILY           do something every day.
 *   COUNT_UP        add up to a total by a date ("read 12 books", "save $1,500").
 *   MILESTONE       reach a best result by a date ("a 5K under 30 minutes");
 *                   the best entry so far counts, not the latest.
 *   SELF_RATED      anything that resists measuring: a weekly 1–10 rating.
 *
 * There is no way to store several measures on one goal: combined goals
 * can't be expressed, whatever their wording (docs/trevana-focus.md).
 */
import { type PlainDate, addDays, daysBetween, isPlainDate } from "@trevana/domain";

export const GOAL_SHAPES = [
  "REACH",
  "TIMES_PER_WEEK",
  "UNDER_LIMIT",
  "DAILY",
  "COUNT_UP",
  "MILESTONE",
  "SELF_RATED",
] as const;
export type GoalShape = (typeof GOAL_SHAPES)[number];

export const GOAL_STATUSES = ["ACTIVE", "PAUSED", "DONE", "ARCHIVED"] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];

export const GOAL_ACTIONS = ["pause", "resume", "complete", "archive"] as const;
export type GoalAction = (typeof GOAL_ACTIONS)[number];

/** What a goal's numbers count. USD is the only currency for now. */
export const GOAL_UNITS = [
  "lb",
  "kg",
  "usd",
  "books",
  "workouts",
  "runs",
  "sessions",
  "minutes",
  "pages",
  "times",
  "days",
  "rating",
] as const;
export type GoalUnit = (typeof GOAL_UNITS)[number];

/** Units read as body weight: progress uses a 7-day average and safety limits apply. */
export const WEIGHT_UNITS: ReadonlySet<GoalUnit> = new Set(["lb", "kg"]);

/** The fastest weight loss a goal may plan for (docs: 1–2 lb a week). */
export const MAX_WEEKLY_WEIGHT_LOSS: Record<"lb" | "kg", number> = { lb: 2, kg: 0.9 };

export const MAX_GOAL_TITLE_LENGTH = 120;
export const MAX_GOAL_DAYS = 3 * 366;
export const MAX_GOAL_VALUE = 10_000_000;
export const RATING_MIN = 1;
export const RATING_MAX = 10;

/** The parts of a goal its rules look at. Dates are the person's local dates. */
export interface GoalSpec {
  title: string;
  shape: GoalShape;
  unit: GoalUnit;
  /** REACH: where you are now (required). MILESTONE: your current best (optional). */
  startValue: number | null;
  /** REACH, COUNT_UP, MILESTONE: the target. TIMES_PER_WEEK: times a week. UNDER_LIMIT: the weekly limit. */
  targetValue: number | null;
  startDate: PlainDate;
  /** Required for REACH, COUNT_UP and MILESTONE; optional for the rest ("for 8 weeks"). */
  endDate: PlainDate | null;
}

export interface GoalProblem {
  field: keyof GoalSpec;
  message: string;
}

const NEEDS_TARGET: ReadonlySet<GoalShape> = new Set([
  "REACH",
  "TIMES_PER_WEEK",
  "UNDER_LIMIT",
  "COUNT_UP",
  "MILESTONE",
]);
const NEEDS_END: ReadonlySet<GoalShape> = new Set(["REACH", "COUNT_UP", "MILESTONE"]);

/** The unit each shape uses when it has only one sensible choice. */
export const FIXED_UNITS: Partial<Record<GoalShape, GoalUnit>> = {
  SELF_RATED: "rating",
  DAILY: "days",
};

/**
 * Checks a goal before it's saved. Returns every problem found (empty when
 * the goal is fine), each tied to the field to fix.
 */
export function validateGoal(goal: GoalSpec): GoalProblem[] {
  const problems: GoalProblem[] = [];
  const title = goal.title.trim();
  if (!title) problems.push({ field: "title", message: "Give the goal a name." });
  if (title.length > MAX_GOAL_TITLE_LENGTH) {
    problems.push({
      field: "title",
      message: `Keep the name under ${MAX_GOAL_TITLE_LENGTH} characters.`,
    });
  }

  const fixed = FIXED_UNITS[goal.shape];
  if (fixed && goal.unit !== fixed) {
    problems.push({ field: "unit", message: `This kind of goal is measured in ${fixed}.` });
  }

  for (const field of ["startValue", "targetValue"] as const) {
    const value = goal[field];
    if (value !== null && (!Number.isFinite(value) || Math.abs(value) > MAX_GOAL_VALUE)) {
      problems.push({ field, message: "That number is out of range." });
    }
  }

  if (NEEDS_TARGET.has(goal.shape)) {
    if (goal.targetValue === null) {
      problems.push({ field: "targetValue", message: "Set a target." });
    } else if (goal.shape !== "REACH" && goal.targetValue <= 0) {
      problems.push({ field: "targetValue", message: "The target must be more than zero." });
    }
  }
  if (goal.shape === "TIMES_PER_WEEK" && goal.targetValue !== null) {
    if (!Number.isInteger(goal.targetValue) || goal.targetValue > 7) {
      problems.push({ field: "targetValue", message: "Choose 1 to 7 times a week." });
    }
  }
  if (goal.shape === "REACH") {
    if (goal.startValue === null) {
      problems.push({ field: "startValue", message: "Where are you starting from?" });
    } else if (goal.targetValue !== null && goal.startValue === goal.targetValue) {
      problems.push({ field: "targetValue", message: "The target is where you already are." });
    }
  }

  if (!isPlainDate(goal.startDate)) {
    problems.push({ field: "startDate", message: "Choose a start date." });
  }
  if (goal.endDate === null) {
    if (NEEDS_END.has(goal.shape))
      problems.push({ field: "endDate", message: "Choose a date to reach it by." });
  } else if (!isPlainDate(goal.endDate)) {
    problems.push({ field: "endDate", message: "Choose a valid date." });
  } else if (isPlainDate(goal.startDate)) {
    const days = daysBetween(goal.startDate, goal.endDate);
    if (days < 7) problems.push({ field: "endDate", message: "Give it at least a week." });
    if (days > MAX_GOAL_DAYS)
      problems.push({ field: "endDate", message: "Keep it within 3 years." });
  }

  if (problems.length === 0) {
    const safe = earliestSafeEndDate(goal);
    if (safe && goal.endDate && daysBetween(goal.endDate, safe) > 0) {
      const unit = goal.unit as "lb" | "kg";
      problems.push({
        field: "endDate",
        message: `Losing more than ${MAX_WEEKLY_WEIGHT_LOSS[unit]} ${unit} a week isn't safe. The earliest healthy date is ${safe}.`,
      });
    }
  }
  return problems;
}

/**
 * For a weight-loss goal: the earliest end date that keeps to the safe weekly
 * rate. Null for every other goal.
 */
export function earliestSafeEndDate(goal: GoalSpec): PlainDate | null {
  if (goal.shape !== "REACH" || !WEIGHT_UNITS.has(goal.unit)) return null;
  if (goal.startValue === null || goal.targetValue === null) return null;
  const loss = goal.startValue - goal.targetValue;
  if (loss <= 0) return null;
  const weeks = loss / MAX_WEEKLY_WEIGHT_LOSS[goal.unit as "lb" | "kg"];
  return addDays(goal.startDate, Math.ceil(weeks * 7));
}

/** Which actions each status allows. */
const ACTIONS: Record<GoalStatus, readonly GoalAction[]> = {
  ACTIVE: ["pause", "complete", "archive"],
  PAUSED: ["resume", "complete", "archive"],
  DONE: ["resume", "archive"],
  ARCHIVED: ["resume"],
};

export function availableGoalActions(status: GoalStatus): readonly GoalAction[] {
  return ACTIONS[status];
}

const NEXT: Record<GoalAction, GoalStatus> = {
  pause: "PAUSED",
  resume: "ACTIVE",
  complete: "DONE",
  archive: "ARCHIVED",
};

/** The status an action leads to, or null when the action isn't allowed now. */
export function applyGoalAction(status: GoalStatus, action: GoalAction): GoalStatus | null {
  return ACTIONS[status].includes(action) ? NEXT[action] : null;
}

/** Whether a goal's numbers go down to succeed (weight loss, a faster time). */
export function goesDown(goal: Pick<GoalSpec, "startValue" | "targetValue">): boolean {
  return (
    goal.startValue !== null && goal.targetValue !== null && goal.targetValue < goal.startValue
  );
}
