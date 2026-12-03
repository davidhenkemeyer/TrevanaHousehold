import { describe, expect, it } from "vitest";
import { formatMinutes, isValidTimeEntry, parseDuration } from "./time.js";

describe("time tracking", () => {
  it("formats and parses durations", () => {
    expect(formatMinutes(90)).toBe("1h 30m");
    expect(formatMinutes(45)).toBe("45m");
    expect(formatMinutes(120)).toBe("2h");
    expect(parseDuration("1h 30m")).toBe(90);
    expect(parseDuration("90m")).toBe(90);
    expect(parseDuration("1.5")).toBe(90);
    expect(parseDuration("2h")).toBe(120);
    expect(parseDuration("soon")).toBeNull();
    expect(parseDuration("0")).toBeNull();
  });

  it("accepts whole minutes up to a day per entry", () => {
    expect(isValidTimeEntry(30)).toBe(true);
    expect(isValidTimeEntry(0)).toBe(false);
    expect(isValidTimeEntry(24 * 60 + 1)).toBe(false);
    expect(isValidTimeEntry(1.5)).toBe(false);
  });
});
