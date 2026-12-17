import type { FocusPlanDto } from "@trevana/focus-contracts";
import { describe, expect, it } from "vitest";
import {
  money,
  pausedLine,
  planAction,
  planIncludes,
  planSummary,
  tierName,
  yearlySaving,
} from "./plan";

const base: FocusPlanDto = {
  tier: "SILVER",
  reason: "SUBSCRIPTION",
  endsAt: "2027-01-05T12:00:00.000Z",
  maxActiveGoals: 3,
  coachAllowanceCents: 500,
  features: { texts: true, connectedAccounts: false },
  paid: {
    tier: "SILVER",
    interval: "month",
    periodEndsAt: "2027-01-05T12:00:00.000Z",
    willRenew: true,
  },
  gift: null,
  goalsPausedByPlan: 0,
};

describe("plan page wording", () => {
  it("names plans and prices", () => {
    expect(tierName("GOLD")).toBe("Gold");
    expect(money(399)).toBe("$3.99");
    expect(planIncludes("BASIC")).toBe("1 active goal · $2.50 of coaching a month");
    expect(planIncludes("GOLD")).toBe("5 active goals · $8 of coaching a month");
    expect(yearlySaving(399, 2999)).toBe("Save 37%");
    expect(yearlySaving(null, 2999)).toBeNull();
  });

  it("summarizes the plan", () => {
    expect(planSummary(base)).toEqual({
      title: "Silver, billed monthly",
      detail: "Renews Jan 5, 2027.",
    });
    expect(planSummary({ ...base, paid: { ...base.paid!, willRenew: false } }).detail).toBe(
      "Cancelled: ends Jan 5, 2027.",
    );
    expect(planSummary({ ...base, tier: "GOLD", reason: "TRIAL" })).toEqual({
      title: "Gold (free trial)",
      detail: "Trial ends Jan 5, 2027, then your Silver plan continues.",
    });
    expect(planSummary({ ...base, tier: null, reason: null, paid: null }).title).toBe("No plan");
  });

  it("knows what each plan's button does", () => {
    expect(planAction(base, "SILVER", "month")).toBe("current");
    expect(planAction(base, "SILVER", "year")).toBe("switch");
    expect(planAction(base, "GOLD", "month")).toBe("switch");
    // Cancelled: choosing the same plan again un-cancels it (a switch).
    expect(
      planAction({ ...base, paid: { ...base.paid!, willRenew: false } }, "SILVER", "month"),
    ).toBe("switch");
    expect(planAction({ ...base, paid: null }, "BASIC", "month")).toBe("choose");
  });

  it("explains paused goals", () => {
    expect(pausedLine(base)).toBeNull();
    expect(pausedLine({ ...base, maxActiveGoals: 1, goalsPausedByPlan: 2 })).toBe(
      "2 goals are paused because your plan covers 1. A bigger plan brings them back; nothing is lost.",
    );
  });
});
