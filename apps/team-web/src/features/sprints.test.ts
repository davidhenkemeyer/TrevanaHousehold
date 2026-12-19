import type { BurndownPoint } from "@trevana/team-contracts";
import { describe, expect, it } from "vitest";
import {
  burndownGeometry,
  capacityPercent,
  capacityText,
  sortSprints,
  sprintDates,
  sprintTitle,
  velocityText,
} from "./sprints";
import { awayText, cellPercent, cellText, parseDay, timeOffText, weekLabel } from "./workload";

describe("sprint wording", () => {
  it("names and dates sprints", () => {
    expect(sprintTitle({ number: 4, goal: "Close November" })).toBe("Sprint 4 · Close November");
    expect(sprintTitle({ number: 4, goal: "" })).toBe("Sprint 4");
    expect(sprintDates({ startDate: "2026-11-10", endDate: "2026-11-23" })).toBe("Nov 10 – Nov 23");
  });

  it("words the capacity bar", () => {
    const s = { plannedMinutes: 1080, capacityMinutes: 1920, unestimatedCount: 2 };
    expect(capacityText(s)).toBe("18h planned of 32h · 2 tasks have no estimate");
    expect(capacityPercent(s)).toBe(56);
    expect(capacityPercent({ plannedMinutes: 3000, capacityMinutes: 1920 })).toBe(100);
    expect(capacityPercent({ plannedMinutes: 0, capacityMinutes: 0 })).toBe(0);
  });

  it("words velocity", () => {
    expect(velocityText({ velocity: { sprints: [], averageMinutes: null } })).toBeNull();
    expect(velocityText({ velocity: { sprints: [], averageMinutes: 1800 } })).toBe(
      "The team usually finishes about 30h a sprint.",
    );
  });

  it("sorts sprints", () => {
    const s = (number: number, status: "PLANNED" | "ACTIVE" | "COMPLETED") =>
      ({ number, status }) as never;
    const sorted = sortSprints([
      s(4, "PLANNED"),
      s(3, "PLANNED"),
      s(2, "ACTIVE"),
      s(1, "COMPLETED"),
    ]);
    expect(sorted.active).toMatchObject({ number: 2 });
    expect(sorted.planned.map((x: { number: number }) => x.number)).toEqual([3, 4]);
    expect(sorted.finished).toHaveLength(1);
  });

  it("scales the burndown", () => {
    const points: BurndownPoint[] = [
      { date: "2026-11-10", remainingMinutes: 600, scopeMinutes: 600, idealMinutes: 600 },
      { date: "2026-11-11", remainingMinutes: 300, scopeMinutes: 600, idealMinutes: 300 },
      { date: "2026-11-12", remainingMinutes: null, scopeMinutes: null, idealMinutes: 0 },
    ];
    const g = burndownGeometry(points, 210, 110, 5)!;
    expect(g.line).toBe("M5.0,5.0 L105.0,55.0");
    expect(g.ideal).toEqual({ x1: 5, y1: 5, x2: 205, y2: 105 });
    expect(burndownGeometry(points.slice(0, 1), 200, 100, 5)).toBeNull();
  });
});

describe("workload wording", () => {
  const cell = { plannedMinutes: 720, capacityMinutes: 1920, awayDays: 1, overloaded: false };
  it("words weeks and cells", () => {
    expect(weekLabel(0, "2026-11-09")).toBe("This week");
    expect(weekLabel(1, "2026-11-16")).toBe("Next week");
    expect(weekLabel(2, "2026-11-23")).toBe("Week of Nov 23");
    expect(cellText(cell)).toBe("12h of 32h");
    expect(
      cellText({ plannedMinutes: 0, capacityMinutes: 0, awayDays: 5, overloaded: false }),
    ).toBe("Away");
    expect(
      cellText({ plannedMinutes: 0, capacityMinutes: 0, awayDays: 0, overloaded: false }),
    ).toBe("0m planned, no time left");
    expect(awayText(cell)).toBe("Away 1 day");
    expect(cellPercent(cell)).toBe(38);
  });

  it("reads dates and words time off", () => {
    expect(parseDay("2026-11-16")).toBe("2026-11-16");
    expect(parseDay("2026-02-30")).toBeNull();
    expect(parseDay("next week")).toBeNull();
    expect(timeOffText({ startDate: "2026-11-16", endDate: "2026-11-16" })).toBe("Nov 16");
    expect(timeOffText({ startDate: "2026-11-16", endDate: "2026-11-20" })).toBe("Nov 16 – Nov 20");
  });
});
