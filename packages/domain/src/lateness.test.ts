import { describe, expect, it } from "vitest";
import { effectivePriority, shouldExpireSuperseded, shouldMarkLate } from "./lateness.js";
import { CHORE_STATUSES, type ChoreStatus } from "./status.js";

const dueAt = new Date("2026-11-10T17:00:00Z");
const after = new Date("2026-11-10T17:00:01Z");

describe("shouldMarkLate", () => {
  it.each<ChoreStatus>(["NEW", "IN_PROGRESS", "DEFERRED", "NEEDS_REWORK"])(
    "marks an overdue %s chore late",
    (status) => {
      expect(shouldMarkLate({ status, isLate: false, dueAt }, after)).toBe(true);
    },
  );

  it.each<ChoreStatus>(["PENDING_REVIEW", "APPROVED", "REJECTED", "CANCELED"])(
    "never marks %s late",
    (status) => {
      expect(shouldMarkLate({ status, isLate: false, dueAt }, after)).toBe(false);
    },
  );

  it("is not late exactly at the deadline", () => {
    expect(shouldMarkLate({ status: "NEW", isLate: false, dueAt }, dueAt)).toBe(false);
  });

  it("does not re-flag an instance that is already late", () => {
    expect(shouldMarkLate({ status: "NEW", isLate: true, dueAt }, after)).toBe(false);
  });
});

describe("effectivePriority", () => {
  it("keeps the stored priority normally", () => {
    expect(effectivePriority("LOW", "NEW", false)).toBe("LOW");
  });

  it("forces HIGH when late or sent back for rework", () => {
    expect(effectivePriority("LOW", "IN_PROGRESS", true)).toBe("HIGH");
    expect(effectivePriority("NORMAL", "NEEDS_REWORK", false)).toBe("HIGH");
  });
});

describe("shouldExpireSuperseded", () => {
  const monday = new Date("2026-12-07T00:00:00Z");
  const thursday = new Date("2026-12-10T00:00:00Z");
  const older = (status: ChoreStatus, board: "NONE" | "OPEN" | "CLAIMED" = "NONE") => ({
    status,
    board,
    occurrenceDate: monday,
  });
  const newer = { occurrenceDate: thursday, availableAt: new Date("2026-12-10T06:00:00Z") };
  const after = new Date("2026-12-10T07:00:00Z");

  it("expires outstanding work once the next occurrence is on Today", () => {
    const expiring = CHORE_STATUSES.filter((s) => shouldExpireSuperseded(older(s), newer, after));
    expect(expiring).toEqual(["NEW", "IN_PROGRESS", "DEFERRED", "NEEDS_REWORK"]);
  });

  it("never expires work waiting for review, or anything final", () => {
    for (const s of ["PENDING_REVIEW", "APPROVED", "REJECTED", "CANCELED", "EXPIRED"] as const)
      expect(shouldExpireSuperseded(older(s), newer, after)).toBe(false);
  });

  it("waits until the newer occurrence is available", () => {
    expect(shouldExpireSuperseded(older("NEW"), newer, new Date("2026-12-10T05:59:59Z"))).toBe(
      false,
    );
    expect(shouldExpireSuperseded(older("NEW"), newer, newer.availableAt)).toBe(true);
  });

  it("needs a later occurrence, and leaves unclaimed job-board jobs to their own rule", () => {
    const same = { occurrenceDate: monday, availableAt: monday };
    expect(shouldExpireSuperseded(older("NEW"), same, after)).toBe(false);
    expect(shouldExpireSuperseded(older("NEW", "OPEN"), newer, after)).toBe(false);
    expect(shouldExpireSuperseded(older("IN_PROGRESS", "CLAIMED"), newer, after)).toBe(true);
  });
});
