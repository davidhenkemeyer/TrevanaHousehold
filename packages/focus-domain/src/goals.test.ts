import { type PlainDate, addDays } from "@trevana/domain";
import { describe, expect, it } from "vitest";
import { type GoalSpec, applyGoalAction, earliestSafeEndDate, validateGoal } from "./goals.js";
import { GOAL_TEMPLATES, templateEndDate } from "./templates.js";
import { validatePlanItem, retiredRule } from "./planItems.js";
import { formatAmount } from "./format.js";

const START = "2027-01-04" as PlainDate;
const weight: GoalSpec = {
  title: "Lose 15 pounds",
  shape: "REACH",
  unit: "lb",
  startValue: 200,
  targetValue: 185,
  startDate: START,
  endDate: addDays(START, 120),
};

describe("validateGoal", () => {
  it("accepts a sensible goal", () => {
    expect(validateGoal(weight)).toEqual([]);
  });

  it("refuses weight loss faster than 2 lb a week, and names the earliest safe date", () => {
    const fast = { ...weight, endDate: addDays(START, 30) };
    const problems = validateGoal(fast);
    expect(problems).toHaveLength(1);
    expect(problems[0]!.field).toBe("endDate");
    expect(problems[0]!.message).toContain(earliestSafeEndDate(fast)!);
    expect(earliestSafeEndDate(fast)).toBe(addDays(START, 53)); // 7.5 weeks
  });

  it("needs a start for REACH and an end date where the shape needs one", () => {
    const fields = validateGoal({ ...weight, startValue: null, endDate: null }).map((p) => p.field);
    expect(fields).toEqual(["startValue", "endDate"]);
  });

  it("limits times a week to 1–7", () => {
    const g: GoalSpec = {
      ...weight,
      shape: "TIMES_PER_WEEK",
      unit: "workouts",
      startValue: null,
      targetValue: 8,
      endDate: null,
    };
    expect(validateGoal(g).map((p) => p.field)).toEqual(["targetValue"]);
  });

  it("fixes the unit for daily and self-rated goals", () => {
    const g: GoalSpec = {
      ...weight,
      shape: "DAILY",
      unit: "lb",
      startValue: null,
      targetValue: null,
      endDate: null,
    };
    expect(validateGoal(g).map((p) => p.field)).toEqual(["unit"]);
  });
});

describe("goal actions", () => {
  it("follows the allowed moves", () => {
    expect(applyGoalAction("ACTIVE", "pause")).toBe("PAUSED");
    expect(applyGoalAction("PAUSED", "resume")).toBe("ACTIVE");
    expect(applyGoalAction("ACTIVE", "resume")).toBeNull();
    expect(applyGoalAction("ARCHIVED", "complete")).toBeNull();
  });
});

describe("templates", () => {
  it("has the 6 decided examples, each valid with a key step", () => {
    expect(GOAL_TEMPLATES.map((t) => t.id)).toEqual([
      "lose-15-lb",
      "work-out-3x",
      "dining-under-100",
      "read-12-books",
      "5k-under-30",
      "save-1500",
    ]);
    for (const t of GOAL_TEMPLATES) {
      const start = t.startValue ?? (t.targetIsChange ? 200 : null);
      const spec: GoalSpec = {
        title: t.title,
        shape: t.shape,
        unit: t.unit,
        startValue: start,
        targetValue: t.targetIsChange ? (start ?? 0) + t.targetValue : t.targetValue,
        startDate: START,
        endDate: templateEndDate(t, START),
      };
      expect(validateGoal(spec), t.id).toEqual([]);
      expect(
        t.plan.some((i) => i.isKey),
        t.id,
      ).toBe(true);
    }
  });
});

describe("plan items", () => {
  it("checks titles and frequencies", () => {
    expect(
      validatePlanItem({ title: " ", recurrence: { freq: "QUARTERLY", startDate: START } }),
    ).toHaveLength(2);
  });

  it("retires an item by ending it yesterday, or not at all if it hasn't started", () => {
    const rule = { freq: "DAILY" as const, startDate: START };
    expect(retiredRule(rule, addDays(START, 10))).toEqual({ ...rule, endDate: addDays(START, 9) });
    expect(retiredRule(rule, START)).toBeNull();
  });
});

describe("formatAmount", () => {
  it("writes units the way people say them", () => {
    expect(formatAmount("usd", 1500)).toBe("$1,500");
    expect(formatAmount("usd", 12.5)).toBe("$12.50");
    expect(formatAmount("minutes", 29.5)).toBe("29:30");
    expect(formatAmount("books", 1)).toBe("1 book");
    expect(formatAmount("lb", 182.4)).toBe("182.4 lb");
    expect(formatAmount("rating", 7)).toBe("7/10");
  });
});
