import type { Plan } from "@trevana/contracts";
import { describe, expect, it } from "vitest";
import { ApiError } from "@trevana/ui/client";
import {
  basicIncludes,
  daysLeft,
  formatPrice,
  isProRequired,
  planHeadline,
  proPerks,
  yearlyLabel,
} from "./plan";

const now = new Date("2026-11-11T12:00:00Z");
const base: Plan = {
  tier: "PRO",
  reason: "TRIAL",
  endsAt: "2026-11-20T12:00:00.000Z",
  trialUsed: false,
  willRenew: false,
  store: null,
  features: {
    extraMembers: true,
    photos: true,
    money: true,
    catalog: true,
    jobBoard: true,
    familyGoal: true,
    textMessages: true,
    fullHistory: true,
    badges: true,
    fullStarterList: true,
    completionTargets: true,
  },
  limits: { maxParents: null, maxKids: null, historyDays: null },
  basicTerms: 2,
};

describe("plan wording", () => {
  it("counts trial days, rounding up and never showing 0 while time is left", () => {
    expect(daysLeft("2026-11-20T12:00:00.000Z", now)).toBe(9);
    expect(daysLeft("2026-11-11T13:00:00.000Z", now)).toBe(1);
    expect(daysLeft("2026-11-10T12:00:00.000Z", now)).toBe(0);
  });

  it("words each state", () => {
    expect(planHeadline(base, now)).toBe("Pro trial · 9 days left");
    expect(planHeadline({ ...base, endsAt: "2026-11-12T12:00:00.000Z" }, now)).toBe(
      "Pro trial · 1 day left",
    );
    expect(planHeadline({ ...base, tier: "BASIC", reason: null, endsAt: null }, now)).toBe(
      "Basic (free)",
    );
    const paid = { ...base, reason: "SUBSCRIPTION" as const, endsAt: "2026-12-11T12:00:00.000Z" };
    expect(planHeadline({ ...paid, willRenew: true }, now)).toBe("Pro · renews Dec 11");
    expect(planHeadline(paid, now)).toBe("Pro · ends Dec 11");
    expect(planHeadline({ ...paid, endsAt: "9999-12-31T00:00:00.000Z" }, now)).toBe("Pro");
  });

  it("lists what Pro adds over the family's own Basic", () => {
    const titles = (terms: 1 | 2) => proPerks({ basicTerms: terms }).map((p) => p.title);
    expect(titles(2)).toEqual(expect.arrayContaining(["Badges", "The full starter list"]));
    expect(titles(1)).not.toContain("Badges");
    expect(proPerks({ basicTerms: 2 })[0]?.detail).toBe("More than 2 parents and 2 kids.");
    expect(proPerks({ basicTerms: 1 })[0]?.detail).toBe("More than 2 parents and 3 kids.");
    expect(basicIncludes({ basicTerms: 2 })).toEqual(
      expect.arrayContaining([
        "Up to 2 parents and 2 kids",
        "20 starter chores",
        "Review, points, XP, levels, and streaks",
        "The last 7 days of history",
      ]),
    );
    expect(basicIncludes({ basicTerms: 1 })).toEqual(
      expect.arrayContaining(["Up to 2 parents and 3 kids", "The last 30 days of history"]),
    );
  });

  it("spots Pro-required errors", () => {
    expect(isProRequired(new ApiError(403, "PRO_REQUIRED", "x"))).toBe(true);
    expect(isProRequired(new ApiError(403, "PARENT_REQUIRED", "x"))).toBe(false);
    expect(isProRequired(new Error("x"))).toBe(false);
  });

  it("labels the yearly price", () => {
    expect(yearlyLabel("$34.99", "$2.92")).toBe("$34.99 a year (about $2.92 a month)");
    expect(yearlyLabel("$34.99", null)).toBe("$34.99 a year");
  });

  it("formats Stripe's amounts", () => {
    expect(formatPrice(3499, "usd")).toBe("$34.99");
    expect(formatPrice(Math.round(3499 / 12), "usd")).toBe("$2.92");
    expect(formatPrice(499, "cad")).toBe("CA$4.99");
  });
});
