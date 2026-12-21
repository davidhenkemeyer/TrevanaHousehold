import type {
  CoachThread,
  CoachTurn,
  GoalDetail,
  GoalDto,
  GoalList,
  ProfileFacts,
} from "@trevana/focus-contracts";
import { describe, expect, it } from "vitest";
import { type Session, useTestApp } from "../../../test/harness.js";
import { FALLBACK_REPLY, REFUSAL_REPLY } from "./service.js";

// The test clock starts at T0: Tuesday 2026-11-10, 06:00 in Chicago.
const TODAY = "2026-11-10";

type ProposedGoalOutput = NonNullable<CoachTurn["proposal"]>["goals"][number];

const strength: ProposedGoalOutput = {
  title: "Strength train 3 times a week",
  shape: "TIMES_PER_WEEK",
  unit: "workouts",
  startValue: null,
  targetValue: 3,
  startDate: TODAY,
  endDate: "2027-01-05",
  steps: [
    {
      title: "20-minute dumbbell workout",
      freq: "WEEKLY",
      byWeekday: [1, 3, 5],
      dueDate: null,
      isKey: true,
      countsToward: true,
    },
    {
      title: "Lay out tomorrow's dumbbells",
      freq: "DAILY",
      byWeekday: null,
      dueDate: null,
      isKey: false,
      countsToward: false,
    },
  ],
  recommendation: {
    approach: "Short dumbbell sessions before work, three days a week.",
    why: "You have dumbbells at home and 20 minutes in the morning.",
    keyActions: ["Keep the dumbbells by the door", "Start with light weights"],
  },
};

const weightLoss: ProposedGoalOutput = {
  ...strength,
  title: "Lose 10 pounds",
  shape: "REACH",
  unit: "lb",
  startValue: 190,
  targetValue: 180,
  endDate: "2027-01-31",
  steps: [
    {
      title: "Walk 30 minutes",
      freq: "DAILY",
      byWeekday: null,
      dueDate: null,
      isKey: true,
      countsToward: false,
    },
  ],
};

const asking = (reply: string, newFacts: CoachTurn["newFacts"] = []): CoachTurn => ({
  reply,
  newFacts,
  proposal: null,
});
const proposing = (reply: string, ...goals: ProposedGoalOutput[]): CoachTurn => ({
  reply,
  newFacts: [],
  proposal: { goals },
});

describe("Trevana Focus's coach", () => {
  const t = useTestApp();

  async function start(): Promise<Session> {
    const person = await t.signup({ displayName: "Sam Lee" });
    const res = await t.request("PATCH", "/v1/focus/profile", {
      session: person,
      body: { timeZone: "America/Chicago", ageConfirmed: true },
    });
    expect(res.statusCode).toBe(200);
    return person;
  }

  async function startChat(session: Session, message: string, templateId?: string) {
    const res = await t.request("POST", "/v1/focus/coach/threads", {
      session,
      body: { message, ...(templateId && { templateId }) },
    });
    expect(res.statusCode, res.body).toBe(201);
    return res.json<CoachThread>();
  }

  async function say(session: Session, threadId: string, message: string) {
    const res = await t.request("POST", `/v1/focus/coach/threads/${threadId}/messages`, {
      session,
      body: { message },
    });
    expect(res.statusCode, res.body).toBe(200);
    return res.json<CoachThread>();
  }

  const lastMessage = (thread: CoachThread) => thread.messages.at(-1)!;

  it("is hidden when no model is set up", async () => {
    t.ai.available = false;
    const person = await start();
    expect((await t.request("GET", "/v1/features")).json()).toMatchObject({ coach: false });
    const res = await t.request("POST", "/v1/focus/coach/threads", {
      session: person,
      body: { message: "I want to get stronger" },
    });
    expect(res.statusCode).toBe(503);
    expect(res.json().error.code).toBe("COACH_UNAVAILABLE");
  });

  it("asks, learns about the person, proposes, and starts the goal with its advice", async () => {
    const person = await start();
    t.ai.reply(asking("Nice! What do you have to work out with, and when do you have time?", []));
    let thread = await startChat(person, "I want to get stronger");
    expect(thread.messages.map((m) => m.role)).toEqual(["PERSON", "COACH"]);
    expect(lastMessage(thread).proposal).toBeNull();
    // The model saw the instructions, today's date, and an empty profile.
    expect(t.ai.calls[0]!.context).toContain("Tuesday, 2026-11-10 (America/Chicago)");
    expect(t.ai.calls[0]!.context).toContain("nothing yet");
    expect(t.ai.calls[0]!.messages).toEqual([{ role: "user", text: "I want to get stronger" }]);

    t.ai.reply({
      ...proposing("Here's a plan: three short dumbbell sessions a week.", strength),
      newFacts: [
        { kind: "EQUIPMENT", text: "Has dumbbells at home", noWeightTargets: false },
        { kind: "SCHEDULE", text: "Free 20 minutes before work", noWeightTargets: false },
      ],
    });
    thread = await say(person, thread.id, "Dumbbells at home, 20 minutes before work.");
    const proposal = lastMessage(thread).proposal!;
    expect(proposal).toHaveLength(1);
    expect(proposal[0]!.steps.map((s) => s.when)).toEqual([
      "Every week on Mon, Wed, Fri",
      "Every day",
    ]);
    expect(thread.messagesLeftToday).toBe(28);

    const facts = (
      await t.request("GET", "/v1/focus/coach/facts", { session: person })
    ).json<ProfileFacts>();
    expect(facts.facts.map((f) => f.text)).toEqual([
      "Has dumbbells at home",
      "Free 20 minutes before work",
    ]);

    // Every call is logged with its cost (Opus 5.5: 1,000 in, 200 out, 3,000 cache reads).
    const usage = await t.db.focusAiUsage.findMany();
    expect(usage).toHaveLength(2);
    expect(usage[0]).toMatchObject({
      purpose: "focus-setup",
      model: "claude-opus-5-5",
      costMicros: 8600,
    });

    const started = await t.request("POST", `/v1/focus/coach/threads/${thread.id}/start`, {
      session: person,
      body: { messageId: lastMessage(thread).id },
    });
    expect(started.statusCode, started.body).toBe(201);
    const goal = started.json<GoalDto>();
    expect(goal.title).toBe("Strength train 3 times a week");
    expect(goal.planItems.map((i) => [i.title, i.isKey, i.countsToward])).toEqual([
      ["20-minute dumbbell workout", true, true],
      ["Lay out tomorrow's dumbbells", false, false],
    ]);
    const detail = (
      await t.request("GET", `/v1/focus/goals/${goal.id}`, { session: person })
    ).json<GoalDetail>();
    expect(detail.recommendation).toEqual(strength.recommendation);

    const after = (
      await t.request("GET", `/v1/focus/coach/threads/${thread.id}`, { session: person })
    ).json<CoachThread>();
    expect(after).toMatchObject({ status: "DONE", goalId: goal.id });
    const again = await t.request("POST", `/v1/focus/coach/threads/${thread.id}/start`, {
      session: person,
      body: { messageId: lastMessage(thread).id },
    });
    expect(again.statusCode).toBe(409);
    expect(again.json().error.code).toBe("ALREADY_STARTED");
  });

  it("sends an unsafe proposal back once, and drops it if it's still wrong", async () => {
    const person = await start();
    const tooFast = { ...weightLoss, endDate: "2026-11-24" };
    t.ai.reply(proposing("Lose 10 pounds in two weeks!", tooFast));
    t.ai.reply(proposing("Lose 10 pounds in two weeks, really!", tooFast));
    const thread = await startChat(person, "Lose 10 pounds fast");
    expect(t.ai.calls).toHaveLength(2);
    const retry = t.ai.calls[1]!.messages.at(-1)!;
    expect(retry.role).toBe("user");
    expect(retry.text).toContain("isn't safe");
    expect(lastMessage(thread)).toMatchObject({ text: FALLBACK_REPLY, proposal: null });
    expect(await t.db.focusAiUsage.count()).toBe(2);

    // Fixed on the retry: the corrected proposal is shown.
    t.ai.reply(proposing("Two weeks is too fast.", tooFast));
    t.ai.reply(proposing("Here's a safe pace instead.", weightLoss));
    const fixed = await say(person, thread.id, "Fine, what's realistic?");
    expect(lastMessage(fixed).text).toBe("Here's a safe pace instead.");
    expect(lastMessage(fixed).proposal![0]!.endDate).toBe("2027-01-31");
  });

  it("never proposes a weight target after a history of disordered eating", async () => {
    const person = await start();
    t.ai.reply({
      reply: "Thanks for telling me. Here's a plan.",
      newFacts: [{ kind: "HEALTH", text: "History of an eating disorder", noWeightTargets: true }],
      proposal: { goals: [weightLoss] },
    });
    t.ai.reply(proposing("Let's focus on movement you enjoy.", strength));
    const thread = await startChat(person, "I'd like to lose weight. I had anorexia years ago.");
    expect(t.ai.calls[1]!.messages.at(-1)!.text).toContain("shouldn't have a weight target");
    expect(lastMessage(thread).proposal![0]!.unit).toBe("workouts");
    // The fact is kept even though the answer it came with was rejected.
    expect(
      await t.db.focusProfileFact.findMany({ select: { text: true, noWeightTargets: true } }),
    ).toEqual([{ text: "History of an eating disorder", noWeightTargets: true }]);

    // Once it's known, later chats are checked against it too.
    t.ai.reply(proposing("A weight goal.", weightLoss));
    t.ai.reply(proposing("A weight goal, again.", weightLoss));
    const later = await startChat(person, "Help me lose weight");
    expect(lastMessage(later).proposal).toBeNull();
  });

  it("splits a combined wish into goals to pick from, and starts only the chosen one", async () => {
    const person = await start();
    t.ai.reply(
      proposing(
        "Those are two goals. Pick one to start now; you can add the other later.",
        weightLoss,
        strength,
      ),
    );
    const thread = await startChat(person, "Lose 10 pounds and get stronger");
    expect(lastMessage(thread).proposal!.map((g) => g.title)).toEqual([
      "Lose 10 pounds",
      "Strength train 3 times a week",
    ]);
    const res = await t.request("POST", `/v1/focus/coach/threads/${thread.id}/start`, {
      session: person,
      body: { messageId: lastMessage(thread).id, option: 1 },
    });
    expect(res.statusCode, res.body).toBe(201);
    const goals = (await t.request("GET", "/v1/focus/goals", { session: person })).json<GoalList>();
    expect(goals.goals.map((g) => g.title)).toEqual(["Strength train 3 times a week"]);
  });

  it("proposes a one-time step with its due date, and starts the goal with it", async () => {
    const person = await start();
    const withBooking: ProposedGoalOutput = {
      ...strength,
      steps: [
        ...strength.steps,
        {
          title: "Book a session with a trainer",
          freq: "ONCE",
          byWeekday: null,
          dueDate: "2026-11-20",
          isKey: false,
          countsToward: false,
        },
      ],
    };
    t.ai.reply(proposing("Here's a plan, with one thing to book first.", withBooking));
    const thread = await startChat(person, "I want to get stronger");
    expect(lastMessage(thread).proposal![0]!.steps.at(-1)!.when).toBe("Once, by Nov 20, 2026");
    const res = await t.request("POST", `/v1/focus/coach/threads/${thread.id}/start`, {
      session: person,
      body: { messageId: lastMessage(thread).id },
    });
    expect(res.statusCode, res.body).toBe(201);
    const goal = (await t.request("GET", "/v1/focus/goals", { session: person })).json<GoalList>()
      .goals[0]!;
    expect(goal.planItems.at(-1)).toMatchObject({
      title: "Book a session with a trainer",
      dueDate: "2026-11-20",
      when: "Once, by Nov 20, 2026",
      isKey: false,
    });
  });

  it("keeps the message when the model is down, so the person can retry", async () => {
    const person = await start();
    t.ai.failNext();
    const res = await t.request("POST", "/v1/focus/coach/threads", {
      session: person,
      body: { message: "Help me read more" },
    });
    expect(res.statusCode).toBe(503);
    const { error } = res.json<{ error: { code: string; details: { threadId: string } } }>();
    expect(error.code).toBe("COACH_UNAVAILABLE");
    const saved = (
      await t.request("GET", `/v1/focus/coach/threads/${error.details.threadId}`, {
        session: person,
      })
    ).json<CoachThread>();
    expect(saved.messages.map((m) => m.role)).toEqual(["PERSON"]);
    expect(await t.db.focusAiUsage.count()).toBe(0);

    t.ai.reply(asking("How much do you read now?"));
    const retried = await t.request("POST", `/v1/focus/coach/threads/${saved.id}/retry`, {
      session: person,
    });
    expect(retried.statusCode, retried.body).toBe(200);
    expect(lastMessage(retried.json<CoachThread>()).text).toBe("How much do you read now?");
    const twice = await t.request("POST", `/v1/focus/coach/threads/${saved.id}/retry`, {
      session: person,
    });
    expect(twice.json().error.code).toBe("NOTHING_TO_RETRY");
  });

  it("answers a refusal with a kind redirect", async () => {
    const person = await start();
    t.ai.reply(null, { refusal: true });
    const thread = await startChat(person, "something off-topic");
    expect(lastMessage(thread).text).toBe(REFUSAL_REPLY);
    expect(t.ai.calls).toHaveLength(1);
  });

  it("limits messages a day (fair use)", async () => {
    const person = await start();
    t.ai.reply(asking("What's the goal?"));
    const thread = await startChat(person, "Hi");
    await t.db.focusCoachMessage.createMany({
      data: Array.from({ length: 29 }, () => ({
        threadId: thread.id,
        role: "PERSON" as const,
        text: "more",
        createdAt: t.deps().now(),
      })),
    });
    const res = await t.request("POST", `/v1/focus/coach/threads/${thread.id}/messages`, {
      session: person,
      body: { message: "One more" },
    });
    expect(res.statusCode).toBe(429);
    expect(res.json().error.code).toBe("COACH_LIMIT");
    expect(t.ai.calls).toHaveLength(1);
  });

  it("keeps to the plan's monthly coaching allowance", async () => {
    const person = await start();
    t.ai.reply(asking("What's the goal?"));
    const thread = await startChat(person, "Hi");
    const send = () =>
      t.request("POST", `/v1/focus/coach/threads/${thread.id}/messages`, {
        session: person,
        body: { message: "Strength" },
      });
    const usage = (costMicros: number, createdAt: Date) => ({
      userId: person.user.id,
      purpose: "focus-setup",
      model: "claude-opus-5-5",
      inputTokens: 0,
      outputTokens: 0,
      cacheWriteTokens: 0,
      cacheReadTokens: 0,
      costMicros,
      createdAt,
    });

    // Last month's spending doesn't count (Oct 31, late evening in Chicago).
    await t.db.focusAiUsage.create({
      data: usage(50_000_000, new Date("2026-11-01T04:00:00Z")),
    });
    t.ai.reply(asking("How many days a week?"));
    expect((await send()).statusCode).toBe(200);

    // The trial is Gold: $8 this month, and this chat has used a little already.
    await t.db.focusAiUsage.create({ data: usage(8_000_000, t.deps().now()) });
    const res = await send();
    expect(res.statusCode).toBe(429);
    expect(res.json().error).toMatchObject({
      code: "COACH_ALLOWANCE",
      details: { resetsOn: "2026-12-01" },
    });
    expect(res.json().error.message).toContain("December 1");
    expect(t.ai.calls).toHaveLength(2);

    // Without a plan (the trial over), no coach at all.
    await t.db.focusAiUsage.deleteMany({});
    await t.db.focusProfile.update({
      where: { userId: person.user.id },
      data: { trialEndsAt: t.deps().now() },
    });
    const ended = await send();
    expect(ended.statusCode).toBe(403);
    expect(ended.json().error.code).toBe("PLAN_REQUIRED");
    expect(t.ai.calls).toHaveLength(2);
  });

  it("keeps everything private: someone else's chats and facts are 404", async () => {
    const person = await start();
    t.ai.reply({
      ...asking("When are you free?"),
      newFacts: [{ kind: "FOOD", text: "No dairy", noWeightTargets: false }],
    });
    const thread = await startChat(person, "Plan my meals");
    const fact = (
      await t.request("GET", "/v1/focus/coach/facts", { session: person })
    ).json<ProfileFacts>().facts[0]!;

    const other = await start();
    for (const [method, url, body] of [
      ["GET", `/v1/focus/coach/threads/${thread.id}`, undefined],
      ["POST", `/v1/focus/coach/threads/${thread.id}/messages`, { message: "hi" }],
      ["POST", `/v1/focus/coach/threads/${thread.id}/start`, { messageId: thread.messages[1]!.id }],
      ["DELETE", `/v1/focus/coach/facts/${fact.id}`, undefined],
    ] as const) {
      const res = await t.request(method, url, { session: other, ...(body && { body }) });
      expect(res.statusCode, `${method} ${url}`).toBe(404);
    }

    // The person can delete what the coach knows.
    const deleted = await t.request("DELETE", `/v1/focus/coach/facts/${fact.id}`, {
      session: person,
    });
    expect(deleted.statusCode).toBe(204);
    expect(
      (await t.request("GET", "/v1/focus/coach/facts", { session: person })).json<ProfileFacts>()
        .facts,
    ).toEqual([]);
  });
});
