import type { PlanItemDto, TodayItem } from "@trevana/focus-contracts";
import { describe, expect, it } from "vitest";
import { dueChoices, stepCaption, todayStepLabel } from "./steps";

const item = (over: Partial<TodayItem>): TodayItem => ({
  planItemId: "a",
  title: "Book the exam",
  isKey: false,
  done: false,
  oneOff: true,
  dueDate: "2026-11-24",
  overdue: false,
  ...over,
});

describe("plan steps in the app", () => {
  it("labels one-time steps on Today by their due date, gently once past it", () => {
    expect(todayStepLabel(item({}))).toBe("Book the exam · by Tue, Nov 24");
    expect(todayStepLabel(item({ overdue: true }))).toBe("Book the exam · was due Tue, Nov 24");
    expect(todayStepLabel(item({ done: true }))).toBe("Book the exam");
    expect(todayStepLabel(item({ dueDate: null }))).toBe("Book the exam");
    expect(todayStepLabel(item({ oneOff: false, isKey: true, title: "Walk" }))).toBe("Walk ★");
  });

  it("captions a done one-time step with its day", () => {
    const step: PlanItemDto = {
      id: "a",
      title: "Book the exam",
      recurrence: { freq: "ONCE", startDate: "2026-11-10" },
      when: "Once, by Nov 24, 2026",
      isKey: false,
      countsToward: false,
      sortOrder: 1,
      dueDate: "2026-11-24",
      doneOn: "2026-11-12",
    };
    expect(stepCaption(step)).toBe("Once, by Nov 24, 2026 · done Thu, Nov 12");
    expect(stepCaption({ ...step, doneOn: null })).toBe("Once, by Nov 24, 2026");
  });

  it("offers due dates up to the goal's end", () => {
    expect(dueChoices("2026-11-10", null).map((c) => c.date)).toEqual([
      null,
      "2026-11-17",
      "2026-11-24",
      "2026-12-08",
      "2027-01-05",
    ]);
    expect(dueChoices("2026-11-10", "2026-12-01").map((c) => c.label)).toEqual([
      "No date",
      "1 week",
      "2 weeks",
      "By the goal's end",
    ]);
  });
});
