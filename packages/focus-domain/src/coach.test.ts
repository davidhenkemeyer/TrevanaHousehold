import { type PlainDate, addDays } from "@trevana/domain";
import { describe, expect, it } from "vitest";
import {
  MAX_FACTS,
  type ProposedGoal,
  checkPlannedGoal,
  checkProposal,
  checkProposals,
  coachAllowanceMonth,
  costMicros,
  factsToAdd,
  plannedGoalItems,
} from "./coach.js";
import { focusPlanFor } from "./plans.js";

const TODAY = "2027-01-04" as PlainDate;

const workouts: ProposedGoal = {
  title: "Strength train 3 times a week",
  shape: "TIMES_PER_WEEK",
  unit: "workouts",
  startValue: null,
  targetValue: 3,
  startDate: TODAY,
  endDate: addDays(TODAY, 56),
  steps: [
    {
      title: "Dumbbell workout, 20 minutes",
      freq: "WEEKLY",
      byWeekday: [1, 3, 5],
      isKey: true,
      countsToward: true,
    },
    { title: "Stretch for 5 minutes", freq: "DAILY", isKey: false, countsToward: false },
  ],
  recommendation: {
    approach: "Short dumbbell sessions before work.",
    why: "You have dumbbells and 20 minutes in the morning.",
    keyActions: ["Lay out the dumbbells the night before"],
  },
};

const weightLoss: ProposedGoal = {
  ...workouts,
  title: "Lose 10 pounds",
  shape: "REACH",
  unit: "lb",
  startValue: 190,
  targetValue: 180,
  endDate: addDays(TODAY, 70),
  steps: [{ title: "Walk 30 minutes", freq: "DAILY", isKey: true, countsToward: false }],
};

describe("checkProposal", () => {
  it("accepts a sensible goal and plan", () => {
    expect(checkProposal(workouts, [], TODAY)).toEqual([]);
    expect(checkProposal(weightLoss, [], TODAY)).toEqual([]);
  });

  it("applies the goal rules, including the safe weight-loss rate", () => {
    const fast = { ...weightLoss, endDate: addDays(TODAY, 14) };
    expect(checkProposal(fast, [], TODAY).join()).toContain("isn't safe");
  });

  it("rules out weight targets after a history of disordered eating", () => {
    const facts = [{ noWeightTargets: true }];
    expect(checkProposal(weightLoss, facts, TODAY).join()).toContain("weight target");
    expect(checkProposal(workouts, facts, TODAY)).toEqual([]);
  });

  it("needs exactly one key step, with days for weekly steps", () => {
    const twoKeys = {
      ...workouts,
      steps: workouts.steps.map((s) => ({ ...s, isKey: true })),
    };
    expect(checkProposal(twoKeys, [], TODAY).join()).toContain("exactly one");
    const noDays = {
      ...workouts,
      steps: [{ ...workouts.steps[0]!, byWeekday: [] }],
    };
    expect(checkProposal(noDays, [], TODAY).join()).toContain("needs its days");
    expect(checkProposal({ ...workouts, steps: [] }, [], TODAY).join()).toContain("at least one");
  });

  it("only lets steps count toward goals that count sessions", () => {
    const counting = {
      ...weightLoss,
      steps: [{ ...weightLoss.steps[0]!, countsToward: true }],
    };
    expect(checkProposal(counting, [], TODAY).join()).toContain("countsToward");
  });

  it("checks a planned goal (the connector's) without a recommendation", () => {
    const { recommendation: _, ...planned } = weightLoss;
    expect(checkPlannedGoal(planned, [], TODAY)).toEqual([]);
    expect(checkPlannedGoal(planned, [{ noWeightTargets: true }], TODAY).join()).toContain(
      "weight target",
    );
    expect(plannedGoalItems(workouts, TODAY)[0]).toEqual({
      title: "Dumbbell workout, 20 minutes",
      recurrence: { freq: "WEEKLY", startDate: TODAY, byWeekday: [1, 3, 5] },
      isKey: true,
      countsToward: true,
      dueDate: null,
    });
  });

  it("takes one-time steps, never key or counting, due by the goal's end", () => {
    const bookIt = {
      title: "Book the exam",
      freq: "ONCE" as const,
      isKey: false,
      countsToward: false,
    };
    const withExam = {
      ...workouts,
      steps: [...workouts.steps, { ...bookIt, dueDate: addDays(TODAY, 14) }],
    };
    expect(checkProposal(withExam, [], TODAY)).toEqual([]);
    expect(plannedGoalItems(withExam, TODAY)[2]).toEqual({
      title: "Book the exam",
      recurrence: { freq: "ONCE", startDate: TODAY },
      isKey: false,
      countsToward: false,
      dueDate: addDays(TODAY, 14),
    });

    const late = {
      ...workouts,
      steps: [...workouts.steps, { ...bookIt, dueDate: addDays(TODAY, 90) }],
    };
    expect(checkProposal(late, [], TODAY).join()).toContain("by the goal's endDate");
    const keyOneOff = {
      ...workouts,
      steps: [
        { ...bookIt, isKey: true },
        { ...workouts.steps[1]!, isKey: false },
      ],
    };
    expect(checkProposal(keyOneOff, [], TODAY).join()).toContain("can't be the key step");
    const counting = { ...workouts, steps: [...workouts.steps, { ...bookIt, countsToward: true }] };
    expect(checkProposal(counting, [], TODAY).join()).toContain("can't count toward");
  });

  it("starts today or within a month", () => {
    expect(
      checkProposal({ ...workouts, startDate: addDays(TODAY, -1) }, [], TODAY).join(),
    ).toContain("start today");
    const late = addDays(TODAY, 40);
    expect(
      checkProposal({ ...workouts, startDate: late, endDate: addDays(late, 56) }, [], TODAY).join(),
    ).toContain("within 30 days");
  });

  it("needs a recommendation with 1 to 3 key actions", () => {
    const none = { ...workouts, recommendation: { ...workouts.recommendation, keyActions: [] } };
    expect(checkProposal(none, [], TODAY).join()).toContain("key actions");
  });
});

describe("checkProposals", () => {
  it("numbers problems when the person picks between several goals", () => {
    const bad = { ...workouts, targetValue: 9 };
    const problems = checkProposals([workouts, bad], [], TODAY);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^Goal 2, targetValue/);
    expect(checkProposals(Array(5).fill(workouts), [], TODAY)[0]).toContain("at most 4");
  });
});

describe("factsToAdd", () => {
  it("skips facts already known (ignoring case and punctuation) and empty ones", () => {
    const added = factsToAdd(
      [{ text: "Has dumbbells" }],
      [
        { kind: "EQUIPMENT", text: "has dumbbells.", noWeightTargets: false },
        { kind: "SCHEDULE", text: "  Free 6–6:30am on weekdays ", noWeightTargets: false },
        { kind: "OTHER", text: "  ", noWeightTargets: false },
        { kind: "SCHEDULE", text: "free 6-6:30am on weekdays", noWeightTargets: false },
      ],
    );
    expect(added.map((f) => f.text)).toEqual(["Free 6–6:30am on weekdays"]);
  });

  it("stops at the limit", () => {
    const existing = Array.from({ length: MAX_FACTS - 1 }, (_, i) => ({ text: `fact ${i}` }));
    const added = factsToAdd(existing, [
      { kind: "OTHER", text: "one", noWeightTargets: false },
      { kind: "OTHER", text: "two", noWeightTargets: false },
    ]);
    expect(added).toHaveLength(1);
  });
});

describe("the coach's monthly allowance", () => {
  it("counts the calendar month, across a year's end", () => {
    expect(coachAllowanceMonth("2026-11-10" as PlainDate)).toEqual({
      start: "2026-11-01",
      next: "2026-12-01",
    });
    expect(coachAllowanceMonth("2026-12-31" as PlainDate)).toEqual({
      start: "2026-12-01",
      next: "2027-01-01",
    });
  });

  it("comes with the plan, and none without one", () => {
    const now = new Date("2027-01-04T12:00:00Z");
    const plan = (tier: "BASIC" | "SILVER" | "GOLD" | null) =>
      focusPlanFor({ trialEndsAt: null, subscription: tier && { tier, endsAt: null } }, now)
        .coachAllowanceMicros;
    expect([plan("BASIC"), plan("SILVER"), plan("GOLD"), plan(null)]).toEqual([
      2_500_000, 5_000_000, 8_000_000, 0,
    ]);
  });
});

describe("costMicros", () => {
  it("prices Opus 5.5 calls, cache reads included", () => {
    // 2,000 in ($0.008) + 500 out ($0.01) + 10,000 cache reads ($0.002) + 1,000 writes ($0.005)
    expect(
      costMicros("claude-opus-5-5", {
        inputTokens: 2000,
        outputTokens: 500,
        cacheReadTokens: 10_000,
        cacheWriteTokens: 1000,
      }),
    ).toBe(25_000);
    expect(
      costMicros("unknown", {
        inputTokens: 1,
        outputTokens: 1,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
      }),
    ).toBe(0);
  });
});
