/**
 * Trevana Focus's AI coach: the rules its output must pass (docs/trevana-focus.md,
 * "The AI coach"). The coach is only ever a suggestion: whatever it proposes is
 * checked here before anyone sees it, and checked again (by the goal rules)
 * when a goal is actually started.
 *
 *   - Profile facts: what the coach has learned about you ("has dumbbells",
 *     "no dairy"), kept for every goal and deletable.
 *   - Proposals: one goal (or, for a combined wish, 2–4 single goals to pick
 *     from) with its plan steps and a short recommendation.
 *   - Safety: the goal rules' limits, one key step, steps that log only what
 *     makes sense, and no weight targets after a history of disordered eating.
 *   - Fair use and cost: a daily message limit, and each call's price.
 */
import { type PlainDate, addDays, compareDates } from "@trevana/domain";
import {
  type GoalShape,
  type GoalSpec,
  type GoalUnit,
  WEIGHT_UNITS,
  validateGoal,
} from "./goals.js";
import { MAX_PLAN_ITEMS, validatePlanItem } from "./planItems.js";
import { type TemplatePlanItem, templateRule } from "./templates.js";

// ---------------------------------------------------------------------------
// Profile facts

export const FACT_KINDS = [
  "EQUIPMENT",
  "SCHEDULE",
  "FOOD",
  "ACTIVITY",
  "LIMIT",
  "HEALTH",
  "OTHER",
] as const;
export type FactKind = (typeof FACT_KINDS)[number];

export const MAX_FACTS = 40;
export const MAX_FACT_LENGTH = 200;

/** How each kind is headed on the Me screen and in the coach's prompt. */
export const FACT_KIND_LABELS: Record<FactKind, string> = {
  EQUIPMENT: "Equipment and places",
  SCHEDULE: "Schedule",
  FOOD: "Food",
  ACTIVITY: "What you already do",
  LIMIT: "Limits and preferences",
  HEALTH: "Health",
  OTHER: "Other",
};

export interface ProfileFact {
  kind: FactKind;
  text: string;
  /** Set for a history of disordered eating: no weight targets, ever. */
  noWeightTargets: boolean;
}

/** Normalizes a fact's text for comparing ("Has dumbbells." = "has dumbbells"). */
export function factKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * The new facts worth keeping: trimmed, not empty, not already known, and
 * within the limit (the newest are dropped once it's full).
 */
export function factsToAdd(
  existing: readonly Pick<ProfileFact, "text">[],
  incoming: readonly ProfileFact[],
): ProfileFact[] {
  const known = new Set(existing.map((f) => factKey(f.text)));
  const room = MAX_FACTS - existing.length;
  const result: ProfileFact[] = [];
  for (const fact of incoming) {
    const text = fact.text.trim().slice(0, MAX_FACT_LENGTH);
    const key = factKey(text);
    if (!key || known.has(key)) continue;
    if (result.length >= room) break;
    known.add(key);
    result.push({ ...fact, text });
  }
  return result;
}

/** Whether these facts rule out weight targets. */
export function weightTargetsRuledOut(facts: readonly Pick<ProfileFact, "noWeightTargets">[]) {
  return facts.some((f) => f.noWeightTargets);
}

// ---------------------------------------------------------------------------
// Proposals

export interface Recommendation {
  /** The approach, in a sentence or two. */
  approach: string;
  /** Why it fits this person (their equipment, schedule, habits). */
  why: string;
  /** The 2–3 actions that matter most. */
  keyActions: string[];
}

export const MAX_RECOMMENDATION_TEXT = 400;
export const MAX_KEY_ACTIONS = 3;

/**
 * A goal with its plan steps, as an AI suggests it: the coach in the app, or
 * the person's own Claude through the Focus connector.
 */
export interface PlannedGoal {
  title: string;
  shape: GoalShape;
  unit: GoalUnit;
  startValue: number | null;
  targetValue: number | null;
  startDate: PlainDate;
  endDate: PlainDate | null;
  steps: TemplatePlanItem[];
}

/** A goal the coach proposes, with its plan, ready to start. */
export interface ProposedGoal extends PlannedGoal {
  recommendation: Recommendation;
}

/** More than one option means the person asked for several things at once: they pick one. */
export const MAX_SPLIT_OPTIONS = 4;
/** How far ahead a one-time step's due date may be, for a goal with no end. */
export const MAX_ONE_OFF_DAYS_AHEAD = 3 * 365;
/** How far ahead a proposed goal may start. */
export const MAX_START_DAYS_AHEAD = 30;

/** Shapes where checking a step off can log one toward the goal. */
const COUNTABLE_SHAPES: ReadonlySet<GoalShape> = new Set(["TIMES_PER_WEEK", "DAILY", "COUNT_UP"]);

/**
 * Everything wrong with a goal an AI suggests, as plain sentences it can be
 * told to fix: the goal rules, a start from today to 30 days ahead, no weight
 * target when the person's facts rule it out, one key step, and steps that
 * log only what makes sense. Empty when it's fine to start.
 */
export function checkPlannedGoal(
  goal: PlannedGoal,
  facts: readonly Pick<ProfileFact, "noWeightTargets">[],
  today: PlainDate,
): string[] {
  const problems: string[] = [];
  const spec: GoalSpec = {
    title: goal.title,
    shape: goal.shape,
    unit: goal.unit,
    startValue: goal.startValue,
    targetValue: goal.targetValue,
    startDate: goal.startDate,
    endDate: goal.endDate,
  };
  for (const p of validateGoal(spec)) problems.push(`${p.field}: ${p.message}`);

  if (compareDates(goal.startDate, today) < 0) {
    problems.push(`startDate: start today (${today}) or later.`);
  } else if (compareDates(goal.startDate, addDays(today, MAX_START_DAYS_AHEAD)) > 0) {
    problems.push(`startDate: start within ${MAX_START_DAYS_AHEAD} days.`);
  }

  if (WEIGHT_UNITS.has(goal.unit) && weightTargetsRuledOut(facts)) {
    problems.push(
      "This person shouldn't have a weight target. Offer a goal about habits instead (movement, regular meals, sleep).",
    );
  }

  if (goal.steps.length === 0) problems.push("steps: give the plan at least one step.");
  if (goal.steps.length > MAX_PLAN_ITEMS) {
    problems.push(`steps: keep the plan to ${MAX_PLAN_ITEMS} steps or fewer.`);
  }
  const keys = goal.steps.filter((s) => s.isKey).length;
  if (goal.steps.length > 0 && keys !== 1) {
    problems.push("steps: mark exactly one step as the key step (the minimum day).");
  }
  goal.steps.forEach((step, i) => {
    for (const p of validatePlanItem({
      title: step.title,
      recurrence: templateRule(step, goal.startDate),
      isKey: step.isKey,
      countsToward: step.countsToward,
      dueDate: step.dueDate ?? null,
    })) {
      problems.push(`steps[${i}]: ${p}`);
    }
    if (step.dueDate) {
      const last = goal.endDate ?? addDays(goal.startDate, MAX_ONE_OFF_DAYS_AHEAD);
      if (compareDates(step.dueDate, last) > 0) {
        problems.push(
          goal.endDate
            ? `steps[${i}]: a one-time step's dueDate must be by the goal's endDate (${goal.endDate}).`
            : `steps[${i}]: keep a one-time step's dueDate within 3 years.`,
        );
      }
    }
    if (step.freq === "WEEKLY" && (step.byWeekday ?? []).length === 0) {
      problems.push(`steps[${i}]: a weekly step needs its days.`);
    }
    if (step.countsToward && (!COUNTABLE_SHAPES.has(goal.shape) || goal.unit === "usd")) {
      problems.push(
        `steps[${i}]: countsToward only fits goals that count sessions or days, not this one.`,
      );
    }
  });
  return problems;
}

/** A planned goal's steps as plan items starting on `startDate`. */
export function plannedGoalItems(goal: Pick<PlannedGoal, "steps">, startDate: PlainDate) {
  return goal.steps.map((step) => ({
    title: step.title,
    recurrence: templateRule(step, startDate),
    isKey: step.isKey,
    countsToward: step.countsToward,
    dueDate: step.freq === "ONCE" ? (step.dueDate ?? null) : null,
  }));
}

/**
 * Everything wrong with a proposed goal, as plain sentences the coach can be
 * told to fix. Empty when it's fine to show.
 */
export function checkProposal(
  goal: ProposedGoal,
  facts: readonly Pick<ProfileFact, "noWeightTargets">[],
  today: PlainDate,
): string[] {
  const problems = checkPlannedGoal(goal, facts, today);
  const rec = goal.recommendation;
  if (!rec.approach.trim() || !rec.why.trim()) {
    problems.push("recommendation: give the approach and why it fits.");
  }
  if (rec.keyActions.length < 1 || rec.keyActions.length > MAX_KEY_ACTIONS) {
    problems.push(`recommendation: give 1 to ${MAX_KEY_ACTIONS} key actions.`);
  }
  for (const text of [rec.approach, rec.why, ...rec.keyActions]) {
    if (text.length > MAX_RECOMMENDATION_TEXT) {
      problems.push(`recommendation: keep each part under ${MAX_RECOMMENDATION_TEXT} characters.`);
      break;
    }
  }
  return problems;
}

/**
 * Checks every option of a proposal. Problems are prefixed with the option's
 * number when there are several.
 */
export function checkProposals(
  goals: readonly ProposedGoal[],
  facts: readonly Pick<ProfileFact, "noWeightTargets">[],
  today: PlainDate,
): string[] {
  if (goals.length === 0) return ["Propose at least one goal, or none at all."];
  if (goals.length > MAX_SPLIT_OPTIONS) {
    return [`Offer at most ${MAX_SPLIT_OPTIONS} goals to choose from.`];
  }
  return goals.flatMap((goal, i) =>
    checkProposal(goal, facts, today).map((p) => (goals.length > 1 ? `Goal ${i + 1}, ${p}` : p)),
  );
}

// ---------------------------------------------------------------------------
// Fair use and cost

/** Messages a person can send the coach in a day (fair use; the trial included). */
export const COACH_MESSAGES_PER_DAY = 30;
export const MAX_COACH_MESSAGE_LENGTH = 2000;
/** A setup chat this long is wandering: it's closed and a new one can start. */
export const MAX_THREAD_MESSAGES = 60;

/**
 * The calendar month the coach's allowance counts (plans.ts,
 * COACH_MONTHLY_ALLOWANCE_MICROS): from the 1st of today's month to the 1st
 * of the next, as dates in the person's time zone.
 */
export function coachAllowanceMonth(today: PlainDate): { start: PlainDate; next: PlainDate } {
  const [year, month] = today.split("-").map(Number) as [number, number];
  const pad = (n: number) => String(n).padStart(2, "0");
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return {
    start: `${year}-${pad(month)}-01` as PlainDate,
    next: `${nextYear}-${pad(nextMonth)}-01` as PlainDate,
  };
}

export const COACH_MODEL = "claude-opus-5-5";

export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
}

/**
 * US dollars per million tokens (Anthropic's list prices, December 2026;
 * cache writes at the 5-minute rate). Dollars per million tokens is the same
 * as millionths of a dollar per token, which is how costs are stored.
 */
export const MODEL_PRICES: Record<
  string,
  { input: number; output: number; cacheWrite: number; cacheRead: number }
> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
};

/** A call's cost in millionths of a US dollar (rounded up). Unknown models cost 0. */
export function costMicros(model: string, usage: AiUsage): number {
  const price = MODEL_PRICES[model];
  if (!price) return 0;
  return Math.ceil(
    usage.inputTokens * price.input +
      usage.outputTokens * price.output +
      usage.cacheWriteTokens * price.cacheWrite +
      usage.cacheReadTokens * price.cacheRead,
  );
}
