import type { GoalDto } from "@trevana/focus-contracts";
import { describe, expect, it } from "vitest";
import { sendSignupAlerts, sendUsageReport } from "../../jobs/usage.js";
import { type Session, useTestApp } from "../../test/harness.js";
import { usageTable } from "./report.js";
import { collectUsage } from "./service.js";

const quiet = { info() {}, warn() {} };
const HOUR = 3_600_000;
const OWNER = "owner@trevana.example";

describe("usage numbers for the owner", () => {
  const t = useTestApp();
  const window = (hours = 24) => {
    const to = t.deps().now();
    return { from: new Date(to.getTime() - hours * HOUR), to };
  };
  /**
   * Rows here are stamped by two clocks: sessions by the app's clock (the
   * harness's, fixed at T0) and most others by Postgres's now(). In production
   * they agree; here, each test first moves the harness clock to the real time.
   */
  const toRealTime = () => t.advance(Date.now() - t.deps().now().getTime());
  /** Today's date in Chicago (where the Focus person lives). */
  const chicagoToday = () =>
    t.deps().now().toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
  const daysAfter = (date: string, days: number) =>
    new Date(Date.parse(`${date}T00:00:00Z`) + days * 24 * HOUR).toISOString().slice(0, 10);

  /** Deps with the usage emails turned on (they're off unless USAGE_REPORT_TO is set). */
  const withUsage = (signupAlerts = false) => {
    const deps = t.deps();
    return { ...deps, config: { ...deps.config, usage: { reportTo: OWNER, signupAlerts } } };
  };

  /** A family where Billy starts today's chore (a chore action makes the family active). */
  async function activeFamily() {
    const mom = await t.signup({ displayName: "Mom" });
    const family = await t.createFamily(mom);
    const familyId = family.family.id;
    const billy = await t.addChild(mom, familyId, { displayName: "Billy" });
    const billySession = await t.switchTo(mom, familyId, billy.id);
    await t.createChore(mom, familyId, { assignMode: "FIXED", eligibleMembershipIds: [billy.id] });
    const today = (await t.agenda(billySession, familyId)).items[0]!;
    const started = await t.request(
      "POST",
      `/v1/families/${familyId}/instances/${today.id}/actions`,
      { session: billySession, body: { action: "start" } },
    );
    expect(started.statusCode).toBe(200);
    return mom;
  }

  async function activeWorkspace() {
    const admin = await t.signup({ displayName: "Olivia" });
    const res = await t.request("POST", "/v1/team/workspaces", {
      session: admin,
      body: { name: "Northwind Office", timeZone: "America/Chicago" },
    });
    expect(res.statusCode).toBe(201);
    const { workspace, teams } = res.json<{ workspace: { id: string }; teams: { id: string }[] }>();
    const task = await t.request("POST", `/v1/team/workspaces/${workspace.id}/tasks`, {
      session: admin,
      body: { teamId: teams[0]!.id, title: "Order paper" },
    });
    expect(task.statusCode).toBe(201);
  }

  async function activeFocusPerson(): Promise<Session> {
    const person = await t.signup({ displayName: "Sam Lee" });
    await t.request("PATCH", "/v1/focus/profile", {
      session: person,
      body: { timeZone: "America/Chicago", ageConfirmed: true },
    });
    const goal = await t.request("POST", "/v1/focus/goals", {
      session: person,
      body: {
        templateId: "work-out-3x",
        title: "Work out 3 times a week",
        shape: "TIMES_PER_WEEK",
        unit: "workouts",
        startValue: null,
        targetValue: 3,
        startDate: chicagoToday(),
        endDate: daysAfter(chicagoToday(), 56),
      },
    });
    expect(goal.statusCode, goal.body).toBe(201);
    const logged = await t.request("POST", `/v1/focus/goals/${goal.json<GoalDto>().id}/entries`, {
      session: person,
      body: { date: chicagoToday(), value: 1 },
    });
    expect(logged.statusCode, logged.body).toBe(201);
    return person;
  }

  it("counts sign-ups, active people, and each app, leaving the demo out", async () => {
    toRealTime();
    await activeFamily();
    await activeWorkspace();
    await activeFocusPerson();
    // Someone who signed up and did nothing else.
    await t.signup({ displayName: "Quiet" });
    // A demo person and family: not customers.
    const demo = await t.signup({ displayName: "Demo Mom" });
    await t.createFamily(demo, "The Riveras");
    await t.db.user.update({ where: { id: demo.user.id }, data: { isDemo: true } });
    t.advance(60_000); // past the database's own timestamps

    const r = await collectUsage(t.db, window());
    expect(r.accounts).toEqual({ new: 4, newKidProfiles: 1, total: 4 });
    // Mom, Billy (his device session), Olivia, Sam, and Quiet.
    expect(r.people.active).toBe(5);
    expect(r.people.signIns).toBeGreaterThanOrEqual(4);
    expect(r.demoSignIns).toBeGreaterThanOrEqual(1);
    expect(r.family).toEqual({
      new: 1,
      active: 1,
      total: 1,
      paying: 0,
      // The harness makes test families Pro with a gift.
      gifted: 1,
      trialing: 1,
    });
    expect(r.team).toEqual({ new: 1, active: 1, total: 1 });
    expect(r.focus).toEqual({
      new: 1,
      active: 1,
      total: 1,
      trialing: 1,
      paying: { BASIC: 0, SILVER: 0, GOLD: 0 },
      gifted: 0,
      aiCalls: 0,
      aiCostMicros: 0,
    });

    // A day later, nobody new and nobody active; the totals stay.
    t.advance(25 * HOUR);
    const later = await collectUsage(t.db, window());
    expect(later.accounts).toMatchObject({ new: 0, total: 4 });
    expect(later.people.active).toBe(0);
    expect(later.family).toMatchObject({ new: 0, active: 0, total: 1 });
    expect(usageTable([{ label: "24 hours", report: later }])).toContain("Totals now: 4 accounts");
  });

  it("emails the daily report only when USAGE_REPORT_TO is set", async () => {
    toRealTime();
    await activeFamily();
    t.advance(60_000); // past the database's own timestamps
    const toOwner = () => t.email.messages.filter((m) => m.to === OWNER);
    expect(await sendUsageReport(t.deps(), quiet)).toBe(false);
    expect(toOwner()).toHaveLength(0);

    expect(await sendUsageReport(withUsage(), quiet)).toBe(true);
    const sent = toOwner().at(-1)!;
    expect(sent.to).toBe(OWNER);
    expect(sent.subject).toBe("Trevana, last 24 hours: 1 new account, 2 active people");
    expect(sent.text).toContain("Active families: 1 of 1");
    expect(sent.text).toContain("(plus 1 kid profile)");
  });

  it("alerts about the previous hour's sign-ups, with what they set up", async () => {
    toRealTime();
    await activeFocusPerson();
    await t.signup({ displayName: "Jo <b>Tester</b>" });
    // Pin their sign-up to the app's clock, so an hour boundary can't fall between.
    await t.db.user.updateMany({ data: { createdAt: t.deps().now() } });
    // Still in the same hour: nothing has finished yet.
    expect(await sendSignupAlerts(withUsage(true), quiet)).toBe(0);
    t.advance(HOUR);
    expect(await sendSignupAlerts(withUsage(false), quiet)).toBe(0);
    expect(await sendSignupAlerts(withUsage(true), quiet)).toBe(2);
    const sent = t.email.messages.filter((m) => m.to === OWNER).at(-1)!;
    expect(sent.subject).toBe("Trevana: 2 new accounts");
    expect(sent.text).toContain("Sam Lee <");
    expect(sent.text).toContain(": Focus");
    expect(sent.text).toContain("nothing set up yet");
    expect(sent.html).not.toContain("<b>Tester");
    // The next hour had no sign-ups: no email.
    t.advance(HOUR);
    expect(await sendSignupAlerts(withUsage(true), quiet)).toBe(0);
  });
});
