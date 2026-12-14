import type { GoalTemplateDto } from "@trevana/focus-contracts";
import { describe, expect, it } from "vitest";
import { chartGeometry } from "./chart";
import { addDays, shortDate } from "./dates";
import { blankForm, formFromTemplate, parseAmount, toCreateBody, withShape } from "./goalForm";

const weightTemplate: GoalTemplateDto = {
  id: "lose-15-lb",
  title: "Lose 15 pounds in the next 4 months",
  description: "",
  shape: "REACH",
  unit: "lb",
  targetValue: -15,
  targetIsChange: true,
  startValue: null,
  startDate: "2026-11-10",
  endDate: "2027-03-10",
  startLabel: "Your weight today",
  logLabel: "Log weight",
  plan: [],
};

describe("the goal form", () => {
  it("turns a change from a template into a target", () => {
    const form = { ...formFromTemplate(weightTemplate), start: "200" };
    expect(form.target).toBe("15");
    expect(toCreateBody(form).body).toMatchObject({
      templateId: "lose-15-lb",
      startValue: 200,
      targetValue: 185,
      endDate: "2027-03-10",
    });
  });

  it("says what's missing", () => {
    expect(toCreateBody(formFromTemplate(weightTemplate)).error).toBe("Enter where you are now.");
    expect(toCreateBody({ ...blankForm("2026-11-10"), title: " " }).error).toBe(
      "Give the goal a name.",
    );
    const count = withShape({ ...blankForm("2026-11-10"), title: "Read" }, "COUNT_UP");
    expect(toCreateBody({ ...count, target: "12" }).error).toBe("Choose a date to reach it by.");
  });

  it("keeps a fitting unit when the shape changes, and drops numbers that no longer apply", () => {
    const daily = withShape({ ...blankForm("2026-11-10"), title: "Meditate" }, "DAILY");
    expect(daily.unit).toBe("days");
    expect(toCreateBody(daily).body).toMatchObject({
      shape: "DAILY",
      targetValue: null,
      startValue: null,
    });
  });

  it("reads numbers the way people type them", () => {
    expect(parseAmount("$1,500")).toBe(1500);
    expect(parseAmount("182.4")).toBe(182.4);
    expect(parseAmount("29:30", "minutes")).toBe(29.5);
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("")).toBeNull();
  });
});

describe("the chart", () => {
  it("scales values and the pace line into the box", () => {
    const g = chartGeometry(
      {
        series: [
          { date: "2026-11-10", value: 200 },
          { date: "2026-11-20", value: 198 },
        ],
        paceLine: {
          from: { date: "2026-11-10", value: 200 },
          to: { date: "2027-03-10", value: 185 },
        },
      },
      300,
      100,
      0,
    )!;
    expect(g.dots[0]!.x).toBe(0);
    expect(g.pace!.x2).toBe(300);
    // The start (200) is near the top, the target (185) near the bottom.
    expect(g.pace!.y1).toBeLessThan(g.pace!.y2);
    expect(g.line.startsWith("M 0 ")).toBe(true);
  });

  it("has nothing to draw without data", () => {
    expect(chartGeometry({ series: [], paceLine: null }, 300, 100)).toBeNull();
  });

  it("waits for a second day before drawing", () => {
    const week = { date: "2026-12-07", value: 0 };
    expect(
      chartGeometry({ series: [week], paceLine: { from: week, to: week } }, 300, 100),
    ).toBeNull();
  });
});

describe("dates", () => {
  it("formats and moves days without time-zone drift", () => {
    expect(shortDate("2026-11-10")).toBe("Tue, Nov 10");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});
