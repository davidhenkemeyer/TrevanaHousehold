import { type PlainDate, parsePlainDate } from "@trevana/domain";
import { describe, expect, it } from "vitest";
import { burndown, capacityFit, rankBetween, sprintEndDate, velocity } from "./sprints.js";

const d = (s: string): PlainDate => parsePlainDate(s);

describe("sprints", () => {
  it("runs whole weeks", () => {
    expect(sprintEndDate(d("2027-01-04"), 2)).toBe("2027-01-17");
  });

  it("burns down from the entries, with an ideal line", () => {
    const range = { start: d("2027-01-04"), end: d("2027-01-08") };
    const points = burndown(
      range,
      [
        {
          estimateMinutes: 120,
          addedOn: d("2027-01-01"),
          removedOn: null,
          doneOn: d("2027-01-05"),
        },
        { estimateMinutes: 60, addedOn: d("2027-01-01"), removedOn: null, doneOn: null },
        // added mid-sprint
        { estimateMinutes: 60, addedOn: d("2027-01-06"), removedOn: null, doneOn: null },
        // taken out on day 2
        { estimateMinutes: 30, addedOn: d("2027-01-01"), removedOn: d("2027-01-05"), doneOn: null },
      ],
      d("2027-01-06"),
    );
    expect(points.map((p) => p.remainingMinutes)).toEqual([210, 60, 120, null, null]);
    expect(points.map((p) => p.scopeMinutes)).toEqual([210, 180, 240, null, null]);
    expect(points.map((p) => p.idealMinutes)).toEqual([210, 158, 105, 53, 0]);
  });

  it("averages the last three sprints", () => {
    const v = velocity([
      { number: 2, completedMinutes: 600 },
      { number: 1, completedMinutes: 100 },
      { number: 3, completedMinutes: 300 },
      { number: 4, completedMinutes: 300 },
    ]);
    expect(v.sprints.map((s) => s.number)).toEqual([1, 2, 3, 4]);
    expect(v.averageMinutes).toBe(400);
    expect(velocity([]).averageMinutes).toBeNull();
  });

  it("says whether a sprint fits", () => {
    expect(capacityFit(500, 1000)).toBe("FITS");
    expect(capacityFit(900, 1000)).toBe("TIGHT");
    expect(capacityFit(1001, 1000)).toBe("OVER");
    expect(capacityFit(0, 0)).toBe("FITS");
  });

  it("ranks between neighbors", () => {
    expect(rankBetween(null, null)).toBe(0);
    expect(rankBetween(null, 2048)).toBe(1024);
    expect(rankBetween(2048, null)).toBe(3072);
    expect(rankBetween(1024, 2048)).toBe(1536);
  });
});
