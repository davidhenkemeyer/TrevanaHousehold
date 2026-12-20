import { describe, expect, it } from "vitest";
import { parsePlainDate as d } from "./calendar.js";
import {
  choresToTarget,
  classifyOccurrence,
  completionStats,
  isValidCompletionTarget,
  periodsOf,
} from "./completion.js";

const due = new Date("2026-12-10T18:00:00Z");
const early = new Date("2026-12-10T17:00:00Z");
const late = new Date("2026-12-10T19:00:00Z");

describe("classifyOccurrence", () => {
  it("counts work handed in by the deadline as on time, even before review", () => {
    for (const status of ["PENDING_REVIEW", "APPROVED", "NEEDS_REWORK"] as const)
      expect(classifyOccurrence({ status, dueAt: due, firstSubmittedAt: early })).toBe("ON_TIME");
  });

  it("counts late work once it's approved", () => {
    expect(classifyOccurrence({ status: "APPROVED", dueAt: due, firstSubmittedAt: late })).toBe(
      "DONE_LATE",
    );
    expect(
      classifyOccurrence({ status: "PENDING_REVIEW", dueAt: due, firstSubmittedAt: late }),
    ).toBe("OPEN");
  });

  it("counts expired and rejected chores as missed, and ignores canceled ones", () => {
    expect(classifyOccurrence({ status: "EXPIRED", dueAt: due, firstSubmittedAt: null })).toBe(
      "MISSED",
    );
    expect(classifyOccurrence({ status: "REJECTED", dueAt: due, firstSubmittedAt: early })).toBe(
      "MISSED",
    );
    expect(classifyOccurrence({ status: "CANCELED", dueAt: due, firstSubmittedAt: null })).toBe(
      "IGNORED",
    );
  });

  it("leaves outstanding chores open, late or not", () => {
    for (const status of ["NEW", "IN_PROGRESS", "DEFERRED"] as const)
      expect(classifyOccurrence({ status, dueAt: due, firstSubmittedAt: null })).toBe("OPEN");
  });
});

describe("completionStats", () => {
  it("rounds the done share of settled chores down to a whole percent", () => {
    expect(completionStats(["ON_TIME", "ON_TIME", "DONE_LATE", "MISSED", "OPEN"])).toEqual({
      onTime: 2,
      doneLate: 1,
      missed: 1,
      rate: 75,
    });
    expect(completionStats(["ON_TIME", "ON_TIME", "MISSED"]).rate).toBe(66);
  });

  it("has no rate until something is settled", () => {
    expect(completionStats(["OPEN", "IGNORED"]).rate).toBeNull();
    expect(completionStats([]).rate).toBeNull();
  });
});

describe("periodsOf", () => {
  const today = d("2026-12-10"); // a Thursday
  it("puts a date in this Monday–Sunday week and this month", () => {
    expect(periodsOf(d("2026-12-07"), today)).toEqual({ week: true, month: true });
    expect(periodsOf(d("2026-12-06"), today)).toEqual({ week: false, month: true });
    expect(periodsOf(d("2026-11-30"), d("2026-12-01"))).toEqual({ week: true, month: false });
  });
  it("leaves out days that haven't come yet", () => {
    expect(periodsOf(d("2026-12-11"), today)).toEqual({ week: false, month: false });
  });
});

describe("targets", () => {
  it("accepts 50 to 100 in steps of 5", () => {
    expect([50, 80, 100].every(isValidCompletionTarget)).toBe(true);
    expect([45, 82, 105, 80.5].some(isValidCompletionTarget)).toBe(false);
  });

  it("says how many more done chores reach the target", () => {
    const stats = completionStats(["ON_TIME", "ON_TIME", "ON_TIME", "MISSED", "MISSED"]); // 60%
    expect(choresToTarget(stats, 80)).toBe(5); // 8 of 10
    expect(choresToTarget(stats, 60)).toBe(0);
    expect(choresToTarget(stats, 100)).toBeNull();
    expect(choresToTarget(completionStats([]), 80)).toBe(0);
  });
});
