import { describe, expect, it } from "vitest";
import {
  type FocusPriceIds,
  focusGiftAfterRedeeming,
  focusPlanFor,
  focusTrialEndsAt,
  higherTier,
  livePlanGoals,
  planForPrice,
} from "./plans.js";

const now = new Date("2027-01-04T12:00:00Z");
const days = (n: number) => new Date(now.getTime() + n * 86_400_000);

describe("focusPlanFor", () => {
  it("takes the best running plan: a Basic subscription keeps the Gold trial until it ends", () => {
    const facts = {
      trialEndsAt: days(10),
      subscription: { tier: "BASIC" as const, endsAt: days(30) },
    };
    expect(focusPlanFor(facts, now)).toMatchObject({ tier: "GOLD", reason: "TRIAL" });
    expect(focusPlanFor(facts, days(11))).toMatchObject({
      tier: "BASIC",
      reason: "SUBSCRIPTION",
      maxActiveGoals: 1,
      coachAllowanceMicros: 2_500_000,
    });
    expect(focusPlanFor(facts, days(31))).toMatchObject({ tier: null, maxActiveGoals: 0 });
  });

  it("counts a gift, and prefers a subscription on a tie", () => {
    const gift = { tier: "SILVER" as const, endsAt: days(20) };
    expect(focusPlanFor({ trialEndsAt: null, subscription: null, gift }, now)).toMatchObject({
      tier: "SILVER",
      reason: "GIFT",
    });
    expect(
      focusPlanFor(
        { trialEndsAt: null, subscription: { tier: "SILVER", endsAt: days(5) }, gift },
        now,
      ),
    ).toMatchObject({ reason: "SUBSCRIPTION" });
    expect(
      focusPlanFor({ trialEndsAt: focusTrialEndsAt(now), subscription: null, gift }, now),
    ).toMatchObject({ tier: "GOLD", reason: "TRIAL" });
  });
});

describe("livePlanGoals", () => {
  const goal = (id: string, day: number) => ({ id, createdAt: days(day) });

  it("covers the oldest goals; the newest over the limit pause", () => {
    const goals = [goal("c", 3), goal("a", 1), goal("b", 2)];
    expect([...livePlanGoals(goals, 2)].sort()).toEqual(["a", "b"]);
    expect(livePlanGoals(goals, 0).size).toBe(0);
    expect(livePlanGoals(goals, 5).size).toBe(3);
  });

  it("lets the next goal through when a covered one is paused (it leaves the list)", () => {
    expect([...livePlanGoals([goal("b", 2), goal("c", 3)], 1)]).toEqual(["b"]);
  });
});

describe("planForPrice", () => {
  const prices: FocusPriceIds = {
    BASIC: { month: "p_bm", year: "p_by" },
    SILVER: { month: "p_sm", year: "p_sy" },
    GOLD: { month: "p_gm", year: "p_gy" },
  };

  it("maps a price to its plan, and anything else to null", () => {
    expect(planForPrice("p_sy", prices)).toEqual({ tier: "SILVER", interval: "year" });
    expect(planForPrice("p_old", prices)).toBeNull();
    expect(planForPrice(null, prices)).toBeNull();
  });
});

describe("gifts", () => {
  it("starts after the trial or a running gift, with the higher tier", () => {
    expect(
      focusGiftAfterRedeeming(
        { gift: null, trialEndsAt: days(10) },
        { tier: "SILVER", days: 30 },
        now,
      ),
    ).toEqual({ tier: "SILVER", endsAt: days(40) });
    expect(
      focusGiftAfterRedeeming(
        { gift: { tier: "GOLD", endsAt: days(5) }, trialEndsAt: null },
        { tier: "BASIC", days: 10 },
        now,
      ),
    ).toEqual({ tier: "GOLD", endsAt: days(15) });
    // An ended gift and trial don't count.
    expect(
      focusGiftAfterRedeeming(
        { gift: { tier: "GOLD", endsAt: days(-5) }, trialEndsAt: days(-1) },
        { tier: "BASIC", days: 10 },
        now,
      ),
    ).toEqual({ tier: "BASIC", endsAt: days(10) });
  });

  it("ranks tiers", () => {
    expect(higherTier("BASIC", "GOLD")).toBe("GOLD");
    expect(higherTier(null, "SILVER")).toBe("SILVER");
    expect(higherTier("SILVER", null)).toBe("SILVER");
  });
});
