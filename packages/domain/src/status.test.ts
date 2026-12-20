import { describe, expect, it } from "vitest";
import { CHORE_STATUSES, isTerminalStatus } from "./status.js";

describe("chore statuses", () => {
  it("treats only APPROVED, REJECTED, CANCELED, and EXPIRED as terminal", () => {
    const terminal = CHORE_STATUSES.filter(isTerminalStatus);
    expect(terminal).toEqual(["APPROVED", "REJECTED", "CANCELED", "EXPIRED"]);
  });
});
