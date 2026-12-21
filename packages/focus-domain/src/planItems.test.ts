import { type PlainDate, addDays } from "@trevana/domain";
import { describe, expect, it } from "vitest";
import {
  type PlanItemSpec,
  describeStep,
  itemsDueOn,
  oneOffState,
  stepLine,
  validatePlanItem,
} from "./planItems.js";
import { computeStreaks } from "./streaks.js";

const START = "2027-01-04" as PlainDate; // Monday

const walk: PlanItemSpec = {
  id: "walk",
  goalId: "g",
  title: "Walk",
  recurrence: { freq: "DAILY", startDate: START },
  isKey: true,
  countsToward: false,
  sortOrder: 0,
};
const exam: PlanItemSpec = {
  id: "exam",
  goalId: "g",
  title: "Book the exam",
  recurrence: { freq: "ONCE", startDate: START },
  isKey: false,
  countsToward: false,
  sortOrder: 1,
  dueDate: addDays(START, 6),
};

const ids = (items: PlanItemSpec[]) => items.map((i) => i.id);

describe("one-off steps", () => {
  it("stay on Today from their start until the day they're done, then leave", () => {
    expect(ids(itemsDueOn([walk, exam], addDays(START, -1)))).toEqual([]);
    expect(ids(itemsDueOn([walk, exam], START))).toEqual(["walk", "exam"]);
    // Not done: still there well past the due date.
    expect(ids(itemsDueOn([walk, exam], addDays(START, 30)))).toEqual(["walk", "exam"]);

    const done = new Map([["exam", addDays(START, 3)]]);
    expect(ids(itemsDueOn([walk, exam], addDays(START, 2), done))).toEqual(["walk", "exam"]);
    expect(ids(itemsDueOn([walk, exam], addDays(START, 3), done))).toEqual(["walk", "exam"]);
    expect(ids(itemsDueOn([walk, exam], addDays(START, 4), done))).toEqual(["walk"]);
  });

  it("read as due by a date, then overdue (no penalty)", () => {
    expect(oneOffState(exam, addDays(START, 6))).toEqual({
      dueDate: addDays(START, 6),
      overdue: false,
    });
    expect(oneOffState(exam, addDays(START, 7)).overdue).toBe(true);
    expect(oneOffState({ dueDate: null }, addDays(START, 99))).toEqual({
      dueDate: null,
      overdue: false,
    });
    expect(describeStep(exam.recurrence, exam.dueDate)).toBe("Once, by Jan 10, 2027");
    expect(describeStep(exam.recurrence)).toBe("Once");
    expect(describeStep(walk.recurrence)).toBe("Every day");
    expect(stepLine(exam, START)).toBe("Book the exam (by Jan 10, 2027)");
    expect(stepLine(exam, addDays(START, 7))).toBe("Book the exam (overdue)");
    expect(stepLine({ ...exam, dueDate: null }, START)).toBe("Book the exam");
  });

  it("never touch streaks", () => {
    const goals = [{ id: "g", startDate: START, endDate: null, active: true }];
    const checkIns = [0, 1, 2].map((d) => ({ planItemId: "walk", date: addDays(START, d) }));
    const today = addDays(START, 2);
    const without = computeStreaks(goals, [walk], checkIns, today);
    const withExam = computeStreaks(goals, [walk, exam], checkIns, today);
    expect(withExam).toEqual(without);
    // A goal with only an undone one-off has no day to miss.
    const onlyExam = computeStreaks(goals, [{ ...exam, id: "x" }], [], today);
    expect(onlyExam.byGoal.get("g")!.current).toBe(0);
  });

  it("are never key, never count, and are due on or after they start", () => {
    expect(validatePlanItem(exam)).toEqual([]);
    expect(validatePlanItem({ ...exam, isKey: true })).toContain(
      "A one-time step can't be the key step.",
    );
    expect(validatePlanItem({ ...exam, countsToward: true })).toContain(
      "A one-time step can't count toward the goal.",
    );
    expect(validatePlanItem({ ...exam, dueDate: addDays(START, -1) })).toContain(
      "Pick a due date on or after the step starts.",
    );
    expect(validatePlanItem({ ...walk, dueDate: START })).toContain(
      "Only one-time steps have a due date.",
    );
  });
});
