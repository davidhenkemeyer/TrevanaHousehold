import { type PlainDate, addDays } from "@trevana/domain";
import { describe, expect, it } from "vitest";
import type { GoalSpec } from "./goals.js";
import { type ProgressEntry, progressFor } from "./progress.js";

const d = (s: string) => s as PlainDate;
const START = d("2027-01-04"); // a Monday

function goal(over: Partial<GoalSpec>): GoalSpec {
  return {
    title: "Goal",
    shape: "REACH",
    unit: "lb",
    startValue: 200,
    targetValue: 185,
    startDate: START,
    endDate: addDays(START, 120),
    ...over,
  };
}
const e = (date: string, value: number): ProgressEntry => ({ date: d(date), value });

describe("REACH", () => {
  it("is on track with no readings on day one", () => {
    const p = progressFor(goal({}), [], START);
    expect(p.pace).toBe("ON_TRACK");
    expect(p.percent).toBe(0);
    expect(p.summary).toBe("Down 0 of 15 lb");
  });

  it("averages the last 7 days of weight readings", () => {
    const entries = [e("2027-01-04", 200), e("2027-01-20", 197), e("2027-01-25", 195)];
    const p = progressFor(goal({}), entries, d("2027-01-25"));
    // Readings within 7 days of the latest: 195 only (Jan 20 is 5 days back: 197 too).
    expect(p.current).toBe(196);
    expect(p.summary).toBe("Down 4 of 15 lb");
  });

  it("says how far behind pace", () => {
    // 60 of 120 days gone, so 7.5 lb expected; 2 lb lost.
    const p = progressFor(goal({}), [e("2027-03-05", 198)], addDays(START, 60));
    expect(p.pace).toBe("BEHIND");
    expect(p.paceText).toBe("5.5 lb behind pace");
  });

  it("is done once the target is reached, and measures from the original start", () => {
    const p = progressFor(goal({ targetValue: 190 }), [e("2027-02-01", 189)], d("2027-02-01"));
    expect(p.pace).toBe("DONE");
    expect(p.percent).toBe(100);
  });

  it("works upward (a balance)", () => {
    const p = progressFor(
      goal({ unit: "usd", startValue: 0, targetValue: 1000 }),
      [e("2027-01-10", 400)],
      d("2027-01-10"),
    );
    expect(p.summary).toBe("Up $400 of $1,000");
    expect(p.pace).toBe("AHEAD");
  });

  it("hasn't started before its start date", () => {
    expect(progressFor(goal({}), [], addDays(START, -1)).pace).toBe("NOT_STARTED");
  });
});

describe("COUNT_UP", () => {
  const books = goal({
    shape: "COUNT_UP",
    unit: "books",
    startValue: null,
    targetValue: 12,
    endDate: d("2027-12-31"),
  });

  it("counts entries and compares with the pace", () => {
    const p = progressFor(books, [e("2027-02-01", 1)], d("2027-04-01"));
    expect(p.summary).toBe("1 of 12 books");
    expect(p.pace).toBe("BEHIND");
    expect(p.paceText).toBe("2 books behind pace");
  });

  it("is on track within a book", () => {
    const p = progressFor(books, [e("2027-02-01", 1), e("2027-03-01", 1)], d("2027-04-01"));
    expect(p.pace).toBe("ON_TRACK");
  });
});

describe("TIMES_PER_WEEK", () => {
  const workouts = goal({
    shape: "TIMES_PER_WEEK",
    unit: "workouts",
    startValue: null,
    targetValue: 3,
    endDate: addDays(START, 55),
  });

  it("is on track early in the week", () => {
    const p = progressFor(workouts, [e("2027-01-04", 1)], d("2027-01-05"));
    expect(p.pace).toBe("ON_TRACK");
    expect(p.summary).toBe("1 of 3 this week");
    expect(p.paceText).toBe("2 to go this week");
  });

  it("is behind when the week can't be met at one a day", () => {
    const p = progressFor(workouts, [], d("2027-01-09")); // Saturday, none done
    expect(p.pace).toBe("BEHIND");
    expect(p.paceText).toBe("2 workouts behind this week");
  });

  it("counts weeks met", () => {
    const entries = [
      e("2027-01-04", 1),
      e("2027-01-06", 1),
      e("2027-01-08", 1),
      e("2027-01-12", 1),
    ];
    const p = progressFor(workouts, entries, d("2027-01-13"));
    expect(p.summary).toBe("1 of 3 this week · 1 of 1 weeks met");
  });

  it("is done for the week at the target", () => {
    const entries = [e("2027-01-04", 1), e("2027-01-05", 1), e("2027-01-06", 1)];
    expect(progressFor(workouts, entries, d("2027-01-06")).paceText).toBe("Done for this week");
  });
});

describe("UNDER_LIMIT", () => {
  const dining = goal({
    shape: "UNDER_LIMIT",
    unit: "usd",
    startValue: null,
    targetValue: 100,
    endDate: null,
  });

  it("shows this week's meter", () => {
    const p = progressFor(dining, [e("2027-01-05", 23), e("2027-01-06", 39)], d("2027-01-07"));
    expect(p.summary).toBe("$62 of $100 this week");
    expect(p.paceText).toBe("$38 left this week");
  });

  it("is behind once over the limit", () => {
    const p = progressFor(dining, [e("2027-01-05", 112)], d("2027-01-07"));
    expect(p.pace).toBe("BEHIND");
    expect(p.paceText).toBe("$12 over this week");
  });
});

describe("DAILY", () => {
  const daily = goal({
    shape: "DAILY",
    unit: "days",
    startValue: null,
    targetValue: null,
    endDate: null,
  });

  it("flags a missed yesterday", () => {
    const p = progressFor(daily, [e("2027-01-04", 1)], d("2027-01-06"));
    expect(p.pace).toBe("BEHIND");
    expect(p.summary).toBe("1 of 2 days");
  });

  it("counts today once done", () => {
    const p = progressFor(daily, [e("2027-01-04", 1), e("2027-01-05", 1)], d("2027-01-05"));
    expect(p.pace).toBe("AHEAD");
    expect(p.summary).toBe("2 of 2 days");
    expect(p.percent).toBe(100);
  });
});

describe("MILESTONE", () => {
  const run = goal({ shape: "MILESTONE", unit: "minutes", startValue: null, targetValue: 30 });

  it("uses the best time, not the latest", () => {
    const p = progressFor(
      run,
      [e("2027-01-05", 36), e("2027-01-12", 33.5), e("2027-01-19", 34)],
      d("2027-01-20"),
    );
    expect(p.current).toBe(33.5);
    expect(p.summary).toBe("Best 33:30 · target 30 min");
  });

  it("is done at the target", () => {
    expect(progressFor(run, [e("2027-03-01", 29.9)], d("2027-03-01")).pace).toBe("DONE");
  });
});

describe("SELF_RATED", () => {
  const rated = goal({
    shape: "SELF_RATED",
    unit: "rating",
    startValue: null,
    targetValue: null,
    endDate: null,
  });

  it("compares with the last rating", () => {
    const p = progressFor(rated, [e("2027-01-04", 5), e("2027-01-11", 7)], d("2027-01-12"));
    expect(p.pace).toBe("AHEAD");
    expect(p.paceText).toBe("Up from 5");
    expect(p.percent).toBe(70);
  });

  it("asks for a rating after a week", () => {
    expect(progressFor(rated, [e("2027-01-04", 5)], d("2027-01-11")).paceText).toBe(
      "Time for this week's rating",
    );
  });
});
