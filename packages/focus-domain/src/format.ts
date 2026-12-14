/**
 * How Focus writes numbers with their units: "$1,500", "182.4 lb",
 * "3 books", "29:30" (a time in minutes), "7/10".
 */
import type { GoalUnit } from "./goals.js";

const SINGULAR: Partial<Record<GoalUnit, string>> = {
  books: "book",
  workouts: "workout",
  runs: "run",
  sessions: "session",
  pages: "page",
  days: "day",
  times: "time",
};

/** Units counted in whole things (a book, a workout), never in fractions. */
export const WHOLE_UNITS: ReadonlySet<GoalUnit> = new Set([
  "books",
  "workouts",
  "runs",
  "sessions",
  "pages",
  "times",
  "days",
]);

/** A number with at most one decimal and thousands separators: 1,500 or 182.4. */
export function formatNumber(value: number, maxDecimals = 1): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: maxDecimals });
}

/** The unit's word for a count ("1 book", "3 books"). */
export function unitWord(unit: GoalUnit, count: number): string {
  if (count === 1 && SINGULAR[unit]) return SINGULAR[unit];
  return unit;
}

/** A value with its unit, written the way people say it. */
export function formatAmount(unit: GoalUnit, value: number): string {
  switch (unit) {
    case "usd": {
      const whole = Number.isInteger(value);
      const text = Math.abs(value).toLocaleString("en-US", {
        minimumFractionDigits: whole ? 0 : 2,
        maximumFractionDigits: 2,
      });
      return `${value < 0 ? "-" : ""}$${text}`;
    }
    case "minutes": {
      // Times (a 5K in 29:30) read better as minutes:seconds.
      const totalSeconds = Math.round(Math.abs(value) * 60);
      const m = Math.floor(totalSeconds / 60);
      const s = totalSeconds % 60;
      return s === 0 ? `${m} min` : `${m}:${String(s).padStart(2, "0")}`;
    }
    case "rating":
      return `${formatNumber(value)}/10`;
    case "lb":
    case "kg":
      return `${formatNumber(value)} ${unit}`;
    default: {
      const n = WHOLE_UNITS.has(unit) ? Math.round(value) : value;
      return `${formatNumber(n)} ${unitWord(unit, n)}`;
    }
  }
}

/** A number in the goal's unit without the unit ("2.1", "$300", "3"), for "2.1 of 15 lb". */
export function formatBare(unit: GoalUnit, value: number): string {
  if (unit === "usd") return formatAmount(unit, value);
  if (unit === "minutes") return formatAmount(unit, value).replace(" min", "");
  return formatNumber(WHOLE_UNITS.has(unit) ? Math.round(value) : value);
}
