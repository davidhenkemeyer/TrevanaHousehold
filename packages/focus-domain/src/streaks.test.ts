import { type PlainDate, addDays } from "@trevana/domain";
import { describe, expect, it } from "vitest";
import { focusDigestDue, focusDigestEmail } from "./emails.js";
import type { PlanItemSpec } from "./planItems.js";
import { focusPlanFor, focusTrialEndsAt } from "./plans.js";
import { type DayResult, computeStreaks, streakFrom } from "./streaks.js";

const START = "2027-01-04" as PlainDate; // Monday

function days(results: DayResult[]) {
  return results.map((result, i) => ({ date: addDays(START, i), result }));
}

describe("streakFrom", () => {
  it("counts done days and skips days with nothing due", () => {
    const s = streakFrom(days(["DONE", "NONE", "DONE", "DONE"]), addDays(START, 3));
    expect(s).toEqual({ current: 3, best: 3, freezes: 0, doneToday: true });
  });

  it("doesn't break on today, which isn't over", () => {
    expect(streakFrom(days(["DONE", "DONE", "MISSED"]), addDays(START, 2)).current).toBe(2);
  });

  it("breaks on a missed day without a freeze", () => {
    const s = streakFrom(days(["DONE", "DONE", "MISSED", "DONE"]), addDays(START, 3));
    expect(s.current).toBe(1);
    expect(s.best).toBe(2);
  });

  it("earns a freeze every 7 days, and uses it on a miss", () => {
    const week: DayResult[] = Array(7).fill("DONE");
    const s = streakFrom(days([...week, "MISSED", "DONE"]), addDays(START, 8));
    expect(s.current).toBe(8);
    expect(s.freezes).toBe(0);
  });

  it("holds at most 2 freezes", () => {
    const s = streakFrom(days(Array(28).fill("DONE")), addDays(START, 27));
    expect(s.freezes).toBe(2);
  });
});

describe("computeStreaks", () => {
  const item = (
    id: string,
    goalId: string,
    isKey: boolean,
    byWeekday?: number[],
  ): PlanItemSpec => ({
    id,
    goalId,
    title: id,
    recurrence: byWeekday
      ? { freq: "WEEKLY", startDate: START, byWeekday }
      : { freq: "DAILY", startDate: START },
    isKey,
    countsToward: false,
    sortOrder: 0,
  });

  it("counts a goal's day by its key item, and the overall day by every active goal", () => {
    const goals = [
      { id: "walk", startDate: START, endDate: null, active: true },
      { id: "gym", startDate: START, endDate: null, active: true },
    ];
    const items = [
      item("w", "walk", true),
      item("meals", "walk", false),
      item("g", "gym", true, [1, 3, 5]),
    ];
    const today = addDays(START, 2); // Wednesday
    const checkIns = [
      { planItemId: "w", date: START },
      { planItemId: "g", date: START },
      { planItemId: "w", date: addDays(START, 1) }, // Tuesday: gym not due
      { planItemId: "w", date: today },
    ];
    const { overall, byGoal } = computeStreaks(goals, items, checkIns, today);
    expect(byGoal.get("walk")!.current).toBe(3);
    expect(byGoal.get("gym")!.current).toBe(1); // Wednesday's gym not done yet
    expect(overall.current).toBe(2); // Mon and Tue; Wed is still open
    expect(overall.doneToday).toBe(false);
  });

  it("ignores paused goals in the overall streak", () => {
    const goals = [{ id: "a", startDate: START, endDate: null, active: false }];
    const { overall, byGoal } = computeStreaks(
      goals,
      [item("x", "a", true)],
      [],
      addDays(START, 3),
    );
    expect(overall.current).toBe(0);
    expect(byGoal.get("a")!.current).toBe(0);
  });
});

describe("plans", () => {
  const now = new Date("2027-01-04T12:00:00Z");

  it("gives Gold during the trial, and nothing after it", () => {
    const trial = focusPlanFor({ trialEndsAt: focusTrialEndsAt(now), subscription: null }, now);
    expect(trial).toMatchObject({ tier: "GOLD", reason: "TRIAL", maxActiveGoals: 5 });
    const later = new Date(now.getTime() + 31 * 86_400_000);
    expect(
      focusPlanFor({ trialEndsAt: focusTrialEndsAt(now), subscription: null }, later),
    ).toMatchObject({
      tier: null,
      maxActiveGoals: 0,
    });
  });

  it("uses the subscription once the trial is over (plans.test.ts covers the rest)", () => {
    const p = focusPlanFor(
      { trialEndsAt: null, subscription: { tier: "BASIC", endsAt: null } },
      now,
    );
    expect(p).toMatchObject({ tier: "BASIC", maxActiveGoals: 1, features: { texts: false } });
  });
});

describe("daily email", () => {
  it("is due once a day after the chosen time", () => {
    expect(focusDigestDue("2027-01-04", "07:45", "07:30", "2027-01-03")).toBe(true);
    expect(focusDigestDue("2027-01-04", "07:00", "07:30", "2027-01-03")).toBe(false);
    expect(focusDigestDue("2027-01-04", "09:00", "07:30", "2027-01-04")).toBe(false);
  });

  it("leads with the streak and escapes goal names", () => {
    const email = focusDigestEmail({
      name: "Sam Lee",
      streak: 12,
      goals: [{ title: "Read <more>", paceText: "On track", items: ["Read for 20 minutes"] }],
      url: "https://focus.trevana.app/go/abc",
      unsubscribeUrl: "https://trevana.app/unsubscribe?t=x",
    })!;
    expect(email.subject).toBe("🔥 Day 12 · 1 thing today");
    expect(email.html).toContain("Read &lt;more&gt;");
    expect(email.text).toContain("- Read for 20 minutes");
  });

  it("says nothing without goals", () => {
    expect(
      focusDigestEmail({ name: "A", streak: 0, goals: [], url: "u", unsubscribeUrl: "u" }),
    ).toBeNull();
  });
});
