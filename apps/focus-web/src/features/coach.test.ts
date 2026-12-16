import type { CoachThread, ProposedGoalDto } from "@trevana/focus-contracts";
import { ApiError } from "@trevana/ui/client";
import { describe, expect, it } from "vitest";
import { awaitingCoach, currentProposal, proposalTarget, savedThreadId } from "./coach";

const goal: ProposedGoalDto = {
  title: "Lose 10 pounds",
  shape: "REACH",
  unit: "lb",
  startValue: 190,
  targetValue: 180,
  startDate: "2026-11-10",
  endDate: "2027-01-31",
  steps: [],
  recommendation: { approach: "", why: "", keyActions: [] },
};

const message = (role: "PERSON" | "COACH", proposal: ProposedGoalDto[] | null = null) => ({
  id: `${role}-${Math.random()}`,
  role,
  text: "",
  proposal,
  createdAt: "2026-11-10T12:00:00.000Z",
});

const thread = (
  messages: CoachThread["messages"],
  status: "OPEN" | "DONE" = "OPEN",
): CoachThread => ({
  id: "t",
  status,
  goalId: null,
  messages,
  messagesLeftToday: 30,
});

describe("the coach chat", () => {
  it("says what a proposed goal's numbers are", () => {
    expect(proposalTarget(goal)).toBe("190 lb → 180 lb by Sun, Jan 31");
    expect(
      proposalTarget({
        ...goal,
        shape: "TIMES_PER_WEEK",
        unit: "workouts",
        startValue: null,
        targetValue: 3,
      }),
    ).toBe("3 times a week until Sun, Jan 31");
    expect(
      proposalTarget({
        ...goal,
        shape: "UNDER_LIMIT",
        unit: "usd",
        targetValue: 100,
        endDate: null,
      }),
    ).toBe("Under $100 a week");
  });

  it("knows when the coach still owes an answer, and which proposal is current", () => {
    expect(awaitingCoach(thread([message("PERSON")]))).toBe(true);
    expect(awaitingCoach(thread([message("PERSON"), message("COACH")]))).toBe(false);
    const proposing = message("COACH", [goal]);
    expect(currentProposal(thread([message("PERSON"), proposing, message("PERSON")]))).toBe(
      proposing,
    );
    expect(currentProposal(thread([proposing], "DONE"))).toBeNull();
  });

  it("finds the chat saved when the coach couldn't answer", () => {
    expect(savedThreadId(new ApiError(503, "COACH_UNAVAILABLE", "", { threadId: "abc" }))).toBe(
      "abc",
    );
    expect(savedThreadId(new ApiError(429, "COACH_LIMIT", ""))).toBeNull();
    expect(savedThreadId(new Error("x"))).toBeNull();
  });
});
