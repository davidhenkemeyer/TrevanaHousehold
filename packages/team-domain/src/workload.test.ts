import { type PlainDate, parsePlainDate } from "@trevana/domain";
import { describe, expect, it } from "vitest";
import {
  capacityForDays,
  isOverloaded,
  isValidTimeOff,
  planWorkload,
  workloadWeeks,
} from "./workload.js";

const d = (s: string): PlainDate => parsePlainDate(s);
// 2027-01-04 is a Monday.
const today = d("2027-01-06");

describe("workload", () => {
  it("shows weeks from this Monday", () => {
    const weeks = workloadWeeks(today, 2);
    expect(weeks).toEqual([
      { start: "2027-01-04", end: "2027-01-10" },
      { start: "2027-01-11", end: "2027-01-17" },
    ]);
  });

  it("spreads capacity over weekdays and takes out days off", () => {
    const week = { start: d("2027-01-04"), end: d("2027-01-10") };
    expect(capacityForDays(2400, week, [])).toBe(2400);
    expect(capacityForDays(2400, week, [{ start: d("2027-01-07"), end: d("2027-01-09") }])).toBe(
      1440,
    );
  });

  it("checks time-off ranges", () => {
    expect(isValidTimeOff({ start: d("2027-01-04"), end: d("2027-01-04") })).toBe(true);
    expect(isValidTimeOff({ start: d("2027-01-05"), end: d("2027-01-04") })).toBe(false);
    expect(isValidTimeOff({ start: d("2027-01-01"), end: d("2027-06-01") })).toBe(false);
  });

  it("places work by due date, overdue now, sprints spread, the rest unscheduled", () => {
    const plan = planWorkload({
      today,
      weeks: 3,
      members: [
        { id: "a", weeklyCapacityMinutes: 600, timeOff: [] },
        {
          id: "b",
          weeklyCapacityMinutes: 600,
          timeOff: [{ start: d("2027-01-11"), end: d("2027-01-15") }],
        },
      ],
      tasks: [
        // shared, due next week
        {
          estimateMinutes: 240,
          loggedMinutes: 0,
          dueDate: d("2027-01-12"),
          assigneeIds: ["a", "b"],
          sprint: null,
        },
        // overdue, partly done
        {
          estimateMinutes: 300,
          loggedMinutes: 60,
          dueDate: d("2027-01-01"),
          assigneeIds: ["a"],
          sprint: null,
        },
        // undated in the sprint: over its 8 workdays left (3 this week, 5 next)
        {
          estimateMinutes: 120,
          loggedMinutes: 0,
          dueDate: null,
          assigneeIds: ["a"],
          sprint: { start: d("2027-01-04"), end: d("2027-01-17") },
        },
        // undated, no sprint
        { estimateMinutes: 90, loggedMinutes: 0, dueDate: null, assigneeIds: ["b"], sprint: null },
        // no estimate, or nobody on it: nothing planned
        {
          estimateMinutes: null,
          loggedMinutes: 0,
          dueDate: today,
          assigneeIds: ["a"],
          sprint: null,
        },
        { estimateMinutes: 60, loggedMinutes: 0, dueDate: today, assigneeIds: [], sprint: null },
      ],
    });
    const [a, b] = plan.rows;
    expect(a!.weeks.map((c) => c.plannedMinutes)).toEqual([285, 195, 0]);
    // This week counts from today (Wednesday): 3 of 5 workdays.
    expect(a!.weeks[0]!.capacityMinutes).toBe(360);
    expect(b!.weeks.map((c) => c.plannedMinutes)).toEqual([0, 120, 0]);
    expect(b!.unscheduledMinutes).toBe(90);
    expect(b!.weeks[1]).toMatchObject({ capacityMinutes: 0, awayDays: 5 });
    expect(isOverloaded(b!.weeks[1]!)).toBe(true);
    expect(isOverloaded(a!.weeks[0]!)).toBe(false);
  });

  it("on a weekend, this week has no time left and sprint work goes to the weekdays ahead", () => {
    const saturday = d("2027-01-09");
    const plan = planWorkload({
      today: saturday,
      weeks: 2,
      members: [{ id: "a", weeklyCapacityMinutes: 2400, timeOff: [] }],
      tasks: [
        {
          estimateMinutes: 300,
          loggedMinutes: 0,
          dueDate: null,
          assigneeIds: ["a"],
          sprint: { start: saturday, end: d("2027-01-15") },
        },
      ],
    });
    expect(plan.rows[0]!.weeks).toEqual([
      { plannedMinutes: 0, capacityMinutes: 0, awayDays: 0 },
      { plannedMinutes: 300, capacityMinutes: 2400, awayDays: 0 },
    ]);
  });
});
