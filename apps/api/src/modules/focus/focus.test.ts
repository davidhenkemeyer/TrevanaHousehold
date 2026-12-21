import type {
  FocusProfileResponse,
  FocusToday,
  GoalDetail,
  GoalDto,
  GoalEntryDto,
  GoalList,
  GoalTemplates,
  PlanItemDto,
} from "@trevana/focus-contracts";
import type { MyWorkspaces } from "@trevana/team-contracts";
import { describe, expect, it } from "vitest";
import { sendFocusDigests } from "../../jobs/focusDigest.js";
import { type Session, days, useTestApp } from "../../test/harness.js";

// The test clock starts at T0: Tuesday 2026-11-10, 06:00 in Chicago.
const TODAY = "2026-11-10";

describe("Trevana Focus", () => {
  const t = useTestApp();

  async function start(session?: Session): Promise<Session> {
    const person = session ?? (await t.signup({ displayName: "Sam Lee" }));
    const res = await t.request("PATCH", "/v1/focus/profile", {
      session: person,
      body: { timeZone: "America/Chicago", ageConfirmed: true },
    });
    expect(res.statusCode).toBe(200);
    return person;
  }

  async function createGoal(session: Session, body: Record<string, unknown>): Promise<GoalDto> {
    const res = await t.request("POST", "/v1/focus/goals", { session, body });
    expect(res.statusCode, res.body).toBe(201);
    return res.json<GoalDto>();
  }

  const workouts = {
    templateId: "work-out-3x",
    title: "Work out 3 times a week for the next 8 weeks",
    shape: "TIMES_PER_WEEK",
    unit: "workouts",
    startValue: null,
    targetValue: 3,
    startDate: TODAY,
    endDate: "2027-01-05",
  };

  const weight = {
    templateId: "lose-15-lb",
    title: "Lose 15 pounds",
    shape: "REACH",
    unit: "lb",
    startValue: 200,
    targetValue: 185,
    startDate: TODAY,
    endDate: "2027-03-10",
  };

  describe("the profile", () => {
    it("starts empty, needs the 18+ confirmation, and starts a Gold trial", async () => {
      const person = await t.signup();
      const empty = await t.request("GET", "/v1/focus/profile", { session: person });
      expect(empty.json<FocusProfileResponse>().profile).toBeNull();

      const noAge = await t.request("PATCH", "/v1/focus/profile", {
        session: person,
        body: { timeZone: "America/Chicago" },
      });
      expect(noAge.statusCode).toBe(400);
      expect(noAge.json().error.code).toBe("AGE_CONFIRMATION_REQUIRED");

      await start(person);
      const profile = (
        await t.request("GET", "/v1/focus/profile", { session: person })
      ).json<FocusProfileResponse>().profile!;
      expect(profile.plan).toMatchObject({ tier: "GOLD", reason: "TRIAL", maxActiveGoals: 5 });
      expect(profile.digestTime).toBe("07:30");
    });

    it("is separate from Family and Team: a Focus-only account has neither", async () => {
      const person = await start();
      const me = await t.request("GET", "/v1/me", { session: person });
      expect(me.json<{ memberships: unknown[] }>().memberships).toEqual([]);
      const workspaces = await t.request("GET", "/v1/team/workspaces", { session: person });
      expect(workspaces.json<MyWorkspaces>().workspaces).toEqual([]);
    });

    it("needs a profile before goals", async () => {
      const person = await t.signup();
      const res = await t.request("GET", "/v1/focus/goals", { session: person });
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("FOCUS_NOT_STARTED");
    });
  });

  describe("goals", () => {
    it("lists the 6 example goals with dates from today", async () => {
      const person = await start();
      const res = await t.request("GET", "/v1/focus/templates", { session: person });
      const { templates } = res.json<GoalTemplates>();
      expect(templates).toHaveLength(6);
      expect(templates[1]).toMatchObject({
        id: "work-out-3x",
        startDate: TODAY,
        endDate: "2027-01-05",
      });
      expect(templates[1]!.plan[0]!.when).toBe("Every week on Mon, Wed, Fri");
    });

    it("creates a goal from a template with its starter plan", async () => {
      const person = await start();
      const goal = await createGoal(person, workouts);
      expect(goal.status).toBe("ACTIVE");
      expect(goal.planItems.map((i) => i.title)).toEqual(["Work out"]);
      expect(goal.planItems[0]).toMatchObject({ isKey: true, countsToward: true });
      expect(goal.logLabel).toBe("Log a workout");
      expect(goal.progress.summary).toBe("0 of 3 this week");
    });

    it("refuses unsafe weight loss, naming the earliest safe date", async () => {
      const person = await start();
      const res = await t.request("POST", "/v1/focus/goals", {
        session: person,
        body: { ...weight, endDate: "2026-12-10" },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("INVALID_GOAL");
      expect(res.json().error.message).toContain("2027-01-02");
    });

    it("keeps goals private: someone else's goal is not found", async () => {
      const owner = await start();
      const goal = await createGoal(owner, workouts);
      const stranger = await start();
      for (const [method, url, body] of [
        ["GET", `/v1/focus/goals/${goal.id}`, undefined],
        ["PATCH", `/v1/focus/goals/${goal.id}`, { version: 0, title: "Mine now" }],
        ["POST", `/v1/focus/goals/${goal.id}/entries`, { date: TODAY, value: 1 }],
        ["DELETE", `/v1/focus/plan-items/${goal.planItems[0]!.id}`, undefined],
      ] as const) {
        const res = await t.request(method, url, { session: stranger, body });
        expect(res.statusCode, url).toBe(404);
      }
      const check = await t.request("POST", "/v1/focus/check-ins", {
        session: stranger,
        body: { planItemId: goal.planItems[0]!.id, date: TODAY },
      });
      expect(check.statusCode).toBe(404);
    });

    it("limits active goals to the plan, and pausing makes room", async () => {
      const person = await start();
      const goals: GoalDto[] = [];
      for (let i = 0; i < 5; i++)
        goals.push(await createGoal(person, { ...workouts, title: `Goal ${i}` }));
      const sixth = await t.request("POST", "/v1/focus/goals", { session: person, body: workouts });
      expect(sixth.statusCode).toBe(403);
      expect(sixth.json().error.code).toBe("GOAL_LIMIT");

      const paused = await t.request("POST", `/v1/focus/goals/${goals[0]!.id}/actions`, {
        session: person,
        body: { action: "pause", version: 0 },
      });
      expect(paused.json<GoalDto>().status).toBe("PAUSED");
      await createGoal(person, workouts);
      const resume = await t.request("POST", `/v1/focus/goals/${goals[0]!.id}/actions`, {
        session: person,
        body: { action: "resume", version: 1 },
      });
      expect(resume.json().error.code).toBe("GOAL_LIMIT");
    });

    it("needs a plan once the trial is over", async () => {
      const person = await start();
      t.advance(days(31));
      const res = await t.request("POST", "/v1/focus/goals", {
        session: await t.refresh(person),
        body: { ...workouts, startDate: "2026-12-11", endDate: "2027-02-05" },
      });
      expect(res.statusCode).toBe(403);
      expect(res.json().error.message).toContain("trial has ended");
    });

    it("records edits, refuses stale ones, and measures from the original start", async () => {
      const person = await start();
      const goal = await createGoal(person, weight);
      await t.request("POST", `/v1/focus/goals/${goal.id}/entries`, {
        session: person,
        body: { date: TODAY, value: 196 },
      });
      const edited = await t.request("PATCH", `/v1/focus/goals/${goal.id}`, {
        session: person,
        body: { version: 0, targetValue: 190 },
      });
      expect(edited.statusCode).toBe(200);
      const after = edited.json<GoalDto>();
      expect(after.version).toBe(1);
      expect(after.progress.summary).toBe("Down 4 of 10 lb");

      const stale = await t.request("PATCH", `/v1/focus/goals/${goal.id}`, {
        session: person,
        body: { version: 0, title: "Old" },
      });
      expect(stale.statusCode).toBe(409);
      expect(stale.json().error.code).toBe("STALE_GOAL");

      const detail = (
        await t.request("GET", `/v1/focus/goals/${goal.id}`, { session: person })
      ).json<GoalDetail>();
      expect(detail.changes).toEqual([
        expect.objectContaining({ field: "targetValue", from: "185", to: "190" }),
      ]);
      expect(detail.entries.map((e) => e.value)).toEqual([196]);
    });
  });

  describe("today and check-offs", () => {
    it("shows today's steps, checks them off once, and logs counted steps", async () => {
      const person = await start();
      // Starting Monday the 9th, so Tuesday has nothing due and Wednesday does.
      const goal = await createGoal(person, { ...workouts, startDate: "2026-11-09" });
      const itemId = goal.planItems[0]!.id;

      const tuesday = (
        await t.request("GET", "/v1/focus/today", { session: person })
      ).json<FocusToday>();
      expect(tuesday.goals[0]!.items).toEqual([]);

      const notDue = await t.request("POST", "/v1/focus/check-ins", {
        session: person,
        body: { planItemId: itemId, date: TODAY },
      });
      expect(notDue.json().error.code).toBe("NOT_DUE");

      // Catch up on Monday's workout (a day back is allowed), twice.
      for (let i = 0; i < 2; i++) {
        const res = await t.request("POST", "/v1/focus/check-ins", {
          session: person,
          body: { planItemId: itemId, date: "2026-11-09" },
        });
        expect(res.statusCode).toBe(200);
      }
      let detail = (
        await t.request("GET", `/v1/focus/goals/${goal.id}`, { session: person })
      ).json<GoalDetail>();
      expect(detail.entries).toEqual([expect.objectContaining({ value: 1, fromCheckIn: true })]);
      expect(detail.goal.progress.summary).toBe("1 of 3 this week");
      expect(detail.goal.streak.current).toBe(1);

      const monday = (
        await t.request("GET", "/v1/focus/today?date=2026-11-09", { session: person })
      ).json<FocusToday>();
      expect(monday.goals[0]!.items).toEqual([
        expect.objectContaining({ planItemId: itemId, isKey: true, done: true }),
      ]);
      expect(monday.streak.current).toBe(1);

      // Undo removes the logged workout too.
      const undo = await t.request("DELETE", "/v1/focus/check-ins", {
        session: person,
        body: { planItemId: itemId, date: "2026-11-09" },
      });
      expect(undo.json()).toEqual({ done: false });
      detail = (
        await t.request("GET", `/v1/focus/goals/${goal.id}`, { session: person })
      ).json<GoalDetail>();
      expect(detail.entries).toEqual([]);
    });

    it("refuses future days and days more than a week back", async () => {
      const person = await start();
      const goal = await createGoal(person, { ...weight, startDate: "2026-11-03" });
      for (const date of ["2026-11-11", "2026-11-02"]) {
        const res = await t.request("POST", `/v1/focus/goals/${goal.id}/entries`, {
          session: person,
          body: { date, value: 199 },
        });
        expect(res.statusCode, date).toBe(400);
      }
    });

    it("keeps past streaks when a step's schedule changes", async () => {
      const person = await start();
      const goal = await createGoal(person, {
        ...weight,
        startDate: "2026-11-08",
        planItems: [
          { title: "Walk", recurrence: { freq: "DAILY", startDate: "2026-11-08" }, isKey: true },
        ],
      });
      const walk = goal.planItems[0]!;
      for (const date of ["2026-11-08", "2026-11-09"]) {
        await t.request("POST", "/v1/focus/check-ins", {
          session: person,
          body: { planItemId: walk.id, date },
        });
      }
      const changed = await t.request("PATCH", `/v1/focus/plan-items/${walk.id}`, {
        session: person,
        body: { recurrence: { freq: "WEEKLY", startDate: TODAY, byWeekday: [2, 4] } },
      });
      expect(changed.statusCode).toBe(200);
      const replacement = changed.json<PlanItemDto>();
      expect(replacement.id).not.toBe(walk.id);
      expect(replacement.when).toBe("Every week on Tue, Thu");

      const after = (
        await t.request("GET", `/v1/focus/goals/${goal.id}`, { session: person })
      ).json<GoalDetail>();
      expect(after.goal.planItems.map((i) => i.id)).toEqual([replacement.id]);
      expect(after.goal.streak.current).toBe(2);
    });

    it("keeps a one-time step on Today until it's done, once, without touching streaks", async () => {
      let person = await start();
      const goal = await createGoal(person, {
        ...workouts,
        planItems: [
          { title: "Walk", recurrence: { freq: "DAILY", startDate: TODAY }, isKey: true },
        ],
      });
      const add = (title: string, startDate: string, dueDate?: string) =>
        t.request("POST", `/v1/focus/goals/${goal.id}/plan-items`, {
          session: person,
          body: { title, recurrence: { freq: "ONCE", startDate }, ...(dueDate && { dueDate }) },
        });
      const added = await add("Book the exam", TODAY, "2026-11-12");
      expect(added.statusCode, added.body).toBe(201);
      const exam = added.json<PlanItemDto>();
      expect(exam).toMatchObject({
        when: "Once, by Nov 12, 2026",
        dueDate: "2026-11-12",
        doneOn: null,
      });

      const itemsOn = async (date?: string) =>
        (
          await t.request("GET", `/v1/focus/today${date ? `?date=${date}` : ""}`, {
            session: person,
          })
        ).json<FocusToday>().goals[0]!.items;
      const examOn = async (date?: string) =>
        (await itemsOn(date)).find((i) => i.planItemId === exam.id);
      const check = (planItemId: string, date: string) =>
        t.request("POST", "/v1/focus/check-ins", { session: person, body: { planItemId, date } });

      expect(await examOn()).toMatchObject({ oneOff: true, overdue: false, done: false });
      const streakBefore = (
        await t.request("GET", "/v1/focus/today", { session: person })
      ).json<FocusToday>().streak;

      // Past its due date and still not done: still there, marked overdue.
      t.advance(days(3)); // Friday, Nov 13
      person = await t.refresh(person);
      expect(await examOn()).toMatchObject({ dueDate: "2026-11-12", overdue: true, done: false });

      expect((await check(exam.id, "2026-11-12")).statusCode).toBe(200);
      expect(await examOn("2026-11-12")).toMatchObject({ done: true, overdue: false });
      expect(await examOn()).toBeUndefined(); // done Thursday: gone from Friday on
      const again = await check(exam.id, "2026-11-13");
      expect(again.statusCode).toBe(409);
      expect(again.json<{ error: { code: string } }>().error.code).toBe("ALREADY_DONE");
      expect((await check(exam.id, "2026-11-12")).statusCode).toBe(200); // same day: no change
      // One-time steps never make or break a streak.
      expect(streakBefore.current).toBe(0);

      // Done weeks ago: still gone, and remembered.
      t.advance(days(20)); // Dec 3, still in the trial
      person = await t.refresh(person);
      expect(await examOn()).toBeUndefined();
      const detail = (
        await t.request("GET", `/v1/focus/goals/${goal.id}`, { session: person })
      ).json<GoalDetail>();
      expect(detail.goal.planItems.find((i) => i.id === exam.id)?.doneOn).toBe("2026-11-12");

      // Undoing a check-off brings the step back.
      const shoes = (await add("Buy shoes", "2026-12-03")).json<PlanItemDto>();
      expect(shoes.when).toBe("Once");
      await check(shoes.id, "2026-12-03");
      expect((await itemsOn()).find((i) => i.planItemId === shoes.id)?.done).toBe(true);
      await t.request("DELETE", "/v1/focus/check-ins", {
        session: person,
        body: { planItemId: shoes.id, date: "2026-12-03" },
      });
      expect((await itemsOn()).find((i) => i.planItemId === shoes.id)?.done).toBe(false);
    });

    it("refuses a key or counting one-time step, a late due date, and switching kinds", async () => {
      const person = await start();
      const goal = await createGoal(person, {
        ...workouts,
        planItems: [
          { title: "Walk", recurrence: { freq: "DAILY", startDate: TODAY }, isKey: true },
        ],
      });
      const add = (body: Record<string, unknown>) =>
        t.request("POST", `/v1/focus/goals/${goal.id}/plan-items`, { session: person, body });
      const once = { freq: "ONCE", startDate: TODAY };
      for (const body of [
        { title: "Book it", recurrence: once, isKey: true },
        { title: "Book it", recurrence: once, countsToward: true },
        { title: "Book it", recurrence: once, dueDate: "2027-02-01" }, // after the goal's end
        { title: "Walk more", recurrence: { freq: "DAILY", startDate: TODAY }, dueDate: TODAY },
      ]) {
        const res = await add(body);
        expect(res.statusCode, JSON.stringify(body)).toBe(400);
        expect(res.json<{ error: { code: string } }>().error.code).toBe("INVALID_PLAN_ITEM");
      }

      const walk = goal.planItems[0]!;
      const toOnce = await t.request("PATCH", `/v1/focus/plan-items/${walk.id}`, {
        session: person,
        body: { recurrence: once },
      });
      expect(toOnce.json<{ error: { code: string } }>().error.code).toBe("STEP_KIND_CHANGE");

      const exam = (await add({ title: "Book it", recurrence: once })).json<PlanItemDto>();
      const dated = await t.request("PATCH", `/v1/focus/plan-items/${exam.id}`, {
        session: person,
        body: { title: "Book the exam", dueDate: "2026-12-01" },
      });
      expect(dated.json<PlanItemDto>()).toMatchObject({ id: exam.id, title: "Book the exam" });
      await t.request("POST", "/v1/focus/check-ins", {
        session: person,
        body: { planItemId: exam.id, date: TODAY },
      });
      const removed = await t.request("DELETE", `/v1/focus/plan-items/${exam.id}`, {
        session: person,
      });
      expect(removed.statusCode).toBe(204);
    });

    it("deletes an entry logged by a check-off by undoing the check-off", async () => {
      const person = await start();
      const goal = await createGoal(person, { ...workouts, startDate: "2026-11-09" });
      await t.request("POST", "/v1/focus/check-ins", {
        session: person,
        body: { planItemId: goal.planItems[0]!.id, date: "2026-11-09" },
      });
      const detail = (
        await t.request("GET", `/v1/focus/goals/${goal.id}`, { session: person })
      ).json<GoalDetail>();
      const entry: GoalEntryDto = detail.entries[0]!;
      const del = await t.request("DELETE", `/v1/focus/entries/${entry.id}`, { session: person });
      expect(del.statusCode).toBe(204);
      const monday = (
        await t.request("GET", "/v1/focus/today?date=2026-11-09", { session: person })
      ).json<FocusToday>();
      expect(monday.goals[0]!.items[0]!.done).toBe(false);
    });

    it("lists goals with the plan", async () => {
      const person = await start();
      await createGoal(person, workouts);
      const list = (
        await t.request("GET", "/v1/focus/goals", { session: person })
      ).json<GoalList>();
      expect(list.goals).toHaveLength(1);
      expect(list.plan.tier).toBe("GOLD");
    });
  });

  describe("the daily email", () => {
    const quiet = { info: () => undefined, warn: () => undefined };
    const send = () => sendFocusDigests(t.deps(), quiet);

    async function confirmed(email: string): Promise<Session> {
      const person = await start(await t.signup({ email, displayName: "Sam Lee" }));
      await t.db.user.update({
        where: { id: person.user.id },
        data: { emailVerifiedAt: new Date() },
      });
      return person;
    }

    it("goes once a day after 07:30 local, with the streak, each goal, and a one-tap link", async () => {
      const person = await confirmed("sam@example.com");
      const goal = await createGoal(person, {
        ...weight,
        startDate: "2026-11-09",
        planItems: [
          {
            title: "Walk 30 minutes",
            recurrence: { freq: "DAILY", startDate: "2026-11-09" },
            isKey: true,
          },
          {
            title: "Book a checkup",
            recurrence: { freq: "ONCE", startDate: "2026-11-09" },
            dueDate: "2026-11-20",
          },
        ],
      });
      await t.request("POST", "/v1/focus/check-ins", {
        session: person,
        body: { planItemId: goal.planItems[0]!.id, date: "2026-11-09" },
      });

      // 06:00 in Chicago: too early.
      expect(await send()).toBe(0);
      t.advance(days(1) / 16); // 07:30
      expect(await send()).toBe(1);
      expect(await send()).toBe(0);

      const email = t.email.messages.at(-1)!;
      expect(email.to).toBe("sam@example.com");
      expect(email.subject).toBe("🔥 Day 1 · 2 things today");
      expect(email.text).toContain("Lose 15 pounds");
      expect(email.text).toContain("- Walk 30 minutes");
      expect(email.text).toContain("- Book a checkup (by Nov 20, 2026)");
      expect(email.text).toContain(`${t.deps().config.focusAppUrl}/go/`);
      expect(email.headers?.["List-Unsubscribe"]).toContain("/v1/focus/unsubscribe?token=focus.");

      // The link signs in to Focus's Today.
      const token = t.lastLinkToken("sam@example.com");
      const redeemed = await t.request("POST", "/v1/auth/link", { body: { token } });
      expect(redeemed.statusCode).toBe(200);
      expect(redeemed.json<{ path: string }>().path).toBe("/");
    });

    it("skips unconfirmed addresses and people without active goals", async () => {
      const unconfirmed = await start(await t.signup());
      await createGoal(unconfirmed, workouts);
      await confirmed("idle@example.com");
      t.advance(days(1) / 16);
      expect(await send()).toBe(0);
    });

    it("stops after one-click unsubscribe, and refuses a forged token", async () => {
      const person = await confirmed("sam@example.com");
      await createGoal(person, workouts);
      t.advance(days(1) / 16);
      await send();
      const header = t.email.messages.at(-1)!.headers!["List-Unsubscribe"]!;
      const token = header.slice(header.indexOf("token=") + 6, -1);

      const forged = await t.request("POST", `/v1/focus/unsubscribe?token=${token.slice(0, -2)}xx`);
      expect(forged.statusCode).toBe(400);
      const ok = await t.request("POST", `/v1/focus/unsubscribe?token=${token}`);
      expect(ok.json()).toEqual({ status: "unsubscribed" });

      t.advance(days(1));
      expect(await send()).toBe(0);
      const profile = (
        await t.request("GET", "/v1/focus/profile", { session: await t.refresh(person) })
      ).json<FocusProfileResponse>();
      expect(profile.profile!.digestEmail).toBe(false);
    });
  });
});
