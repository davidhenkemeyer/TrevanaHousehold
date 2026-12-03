import { describe, expect, it } from "vitest";
import {
  canAddTeam,
  canAddTeamMember,
  teamFeatureMap,
  teamHistoryStart,
  teamPlan,
  teamTrialEndsAt,
} from "./plans.js";

const now = new Date("2026-12-03T12:00:00Z");
const days = (n: number) => new Date(now.getTime() + n * 86_400_000);

describe("Team plans", () => {
  it("gives a 30-day Pro trial, then Free", () => {
    expect(teamTrialEndsAt(now)).toEqual(days(30));
    expect(teamPlan({ trialEndsAt: days(5), proExpiresAt: null }, now)).toMatchObject({
      tier: "PRO",
      reason: "TRIAL",
    });
    expect(teamPlan({ trialEndsAt: days(-1), proExpiresAt: null }, now)).toEqual({
      tier: "FREE",
      reason: null,
      endsAt: null,
      trialUsed: true,
    });
    expect(teamPlan({ trialEndsAt: days(-1), proExpiresAt: days(20) }, now)).toMatchObject({
      tier: "PRO",
      reason: "SUBSCRIPTION",
      endsAt: days(20),
    });
  });

  it("fits 5 people and 1 team on Free, any number on Pro", () => {
    expect(canAddTeamMember({ tier: "FREE" }, 4)).toBe(true);
    expect(canAddTeamMember({ tier: "FREE" }, 5)).toBe(false);
    expect(canAddTeamMember({ tier: "PRO" }, 500)).toBe(true);
    expect(canAddTeam({ tier: "FREE" }, 1)).toBe(false);
    expect(canAddTeam({ tier: "PRO" }, 1)).toBe(true);
    expect(teamFeatureMap({ tier: "FREE" }).sprints).toBe(false);
    expect(teamHistoryStart({ tier: "FREE" }, now)).toEqual(days(-30));
    expect(teamHistoryStart({ tier: "PRO" }, now)).toBeNull();
  });
});
