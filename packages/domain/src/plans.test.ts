import { describe, expect, it } from "vitest";
import {
  boardOpen,
  canAddMember,
  earnsCoins,
  effectivePlan,
  featureMap,
  giftEndsAt,
  historyStart,
  limitsFor,
  photoRequired,
  trialEndsAtFor,
} from "./plans.js";

const now = new Date("2026-11-11T12:00:00Z");
const days = (n: number) => new Date(now.getTime() + n * 86_400_000);
const BASIC = { tier: "BASIC" } as const;
const PRO = { tier: "PRO" } as const;
/** A family made under the first Basic (before December 2026). */
const BASIC_V1 = { tier: "BASIC", basicTerms: 1 } as const;

describe("effectivePlan", () => {
  it("is Pro during the trial", () => {
    expect(effectivePlan({ trialEndsAt: days(3), proExpiresAt: null }, now)).toEqual({
      tier: "PRO",
      reason: "TRIAL",
      endsAt: days(3),
      trialUsed: false,
      basicTerms: 2,
    });
  });

  it("is Basic after the trial, and remembers it was used", () => {
    expect(effectivePlan({ trialEndsAt: days(-1), proExpiresAt: null }, now)).toEqual({
      tier: "BASIC",
      reason: null,
      endsAt: null,
      trialUsed: true,
      basicTerms: 2,
    });
  });

  it("is Pro while a subscription is current, ending at the later date", () => {
    expect(effectivePlan({ trialEndsAt: days(-1), proExpiresAt: days(30) }, now)).toMatchObject({
      tier: "PRO",
      reason: "SUBSCRIPTION",
      endsAt: days(30),
    });
    // Subscribing during the trial keeps the rest of the trial.
    expect(effectivePlan({ trialEndsAt: days(10), proExpiresAt: days(5) }, now)).toMatchObject({
      reason: "SUBSCRIPTION",
      endsAt: days(10),
    });
  });

  it("is Basic once a subscription lapses, and with no trial at all", () => {
    expect(effectivePlan({ trialEndsAt: null, proExpiresAt: days(-1) }, now).tier).toBe("BASIC");
    expect(effectivePlan({ trialEndsAt: null, proExpiresAt: null }, now)).toMatchObject({
      tier: "BASIC",
      trialUsed: false,
    });
    // The exact end moment counts as ended.
    expect(effectivePlan({ trialEndsAt: now, proExpiresAt: null }, now).tier).toBe("BASIC");
  });

  it("keeps a family's Basic terms, and treats unknown ones as current", () => {
    const facts = { trialEndsAt: null, proExpiresAt: null };
    expect(effectivePlan({ ...facts, basicTerms: 1 }, now).basicTerms).toBe(1);
    expect(effectivePlan({ ...facts, basicTerms: 99 }, now).basicTerms).toBe(2);
  });

  it("starts trials 30 days long", () => {
    expect(trialEndsAtFor(now)).toEqual(days(30));
  });
});

describe("limits and features", () => {
  it("fits 2 parents and 2 kids on Basic (3 on the first Basic), any number on Pro", () => {
    expect(canAddMember(BASIC, "CHILD", { parents: 1, kids: 1 })).toBe(true);
    expect(canAddMember(BASIC, "CHILD", { parents: 1, kids: 2 })).toBe(false);
    expect(canAddMember(BASIC_V1, "CHILD", { parents: 1, kids: 2 })).toBe(true);
    expect(canAddMember(BASIC_V1, "CHILD", { parents: 1, kids: 3 })).toBe(false);
    expect(canAddMember(BASIC, "PARENT", { parents: 1, kids: 3 })).toBe(true);
    expect(canAddMember(BASIC, "PARENT", { parents: 2, kids: 0 })).toBe(false);
    expect(canAddMember(PRO, "CHILD", { parents: 2, kids: 9 })).toBe(true);
  });

  it("lists every feature for the app", () => {
    expect(featureMap(BASIC)).toMatchObject({ photos: false, money: false, textMessages: false });
    expect(Object.values(featureMap(BASIC)).some(Boolean)).toBe(false);
    expect(featureMap(BASIC_V1)).toMatchObject({
      badges: true,
      fullStarterList: true,
      familyGoal: false,
      photos: false,
    });
    expect(Object.values(featureMap(PRO)).every(Boolean)).toBe(true);
  });
});

describe("after Pro ends", () => {
  it("stops asking for photos but keeps the setting", () => {
    expect(photoRequired({ requiresPhoto: true }, PRO)).toBe(true);
    expect(photoRequired({ requiresPhoto: true }, BASIC)).toBe(false);
    expect(photoRequired({ requiresPhoto: false }, PRO)).toBe(false);
  });

  it("stops money but never points", () => {
    expect(earnsCoins("MONEY", PRO)).toBe(true);
    expect(earnsCoins("MONEY", BASIC)).toBe(false);
    expect(earnsCoins("POINTS", BASIC)).toBe(true);
    expect(earnsCoins("NONE", PRO)).toBe(false);
  });

  it("closes the job board and shortens history", () => {
    expect(boardOpen(PRO)).toBe(true);
    expect(boardOpen(BASIC)).toBe(false);
    expect(historyStart(PRO, now)).toBeNull();
    expect(historyStart(BASIC, now)).toEqual(days(-7));
    expect(historyStart(BASIC_V1, now)).toEqual(days(-30));
    expect(limitsFor(BASIC_V1)).toEqual({ maxParents: 2, maxKids: 3, historyDays: 30 });
  });
});

describe("gift codes", () => {
  const now = new Date("2026-11-10T12:00:00Z");
  const day = 86_400_000;
  it("counts from now, or adds to a gift that's still running", () => {
    expect(giftEndsAt(null, now, 30).getTime()).toBe(now.getTime() + 30 * day);
    const running = new Date(now.getTime() + 10 * day);
    expect(giftEndsAt(running, now, 30).getTime()).toBe(now.getTime() + 40 * day);
    const ended = new Date(now.getTime() - day);
    expect(giftEndsAt(ended, now, 30).getTime()).toBe(now.getTime() + 30 * day);
  });
});
