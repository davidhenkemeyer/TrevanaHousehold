import { describe, expect, it } from "vitest";
import { TARGET_OPTIONS, breakdownLine, doneLine, targetLine } from "./completion";

const stats = (onTime: number, doneLate: number, missed: number, rate: number | null) => ({
  onTime,
  doneLate,
  missed,
  rate,
});

describe("chores done card", () => {
  it("counts what's done of what's settled", () => {
    expect(doneLine(stats(5, 1, 1, 85))).toBe("6 of 7 done (85%)");
    expect(doneLine(stats(0, 0, 0, null))).toBe("Nothing finished yet");
  });

  it("breaks it down without zeros", () => {
    expect(breakdownLine(stats(5, 1, 1, 85))).toBe("5 on time · 1 late · 1 missed");
    expect(breakdownLine(stats(3, 0, 0, 100))).toBe("3 on time");
  });

  it("words the target encouragingly", () => {
    const month = stats(6, 0, 4, 60);
    expect(targetLine(null, null, month)).toBeNull();
    expect(targetLine(80, 0, stats(9, 0, 1, 90))).toBe("On target: 80% ✓");
    expect(targetLine(80, 10, month)).toBe("10 more done reach 80%");
    expect(targetLine(80, 1, month)).toBe("1 more done reaches 80%");
    expect(targetLine(100, null, month)).toBe("Target 100%: next month is a fresh start");
    expect(targetLine(80, 0, stats(0, 0, 0, null))).toBe("Target: 80% this month");
  });

  it("offers Off and 50% to 100% in tens", () => {
    expect(TARGET_OPTIONS.map((o) => o.label)).toEqual([
      "Off",
      "50%",
      "60%",
      "70%",
      "80%",
      "90%",
      "100%",
    ]);
  });
});
