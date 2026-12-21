/**
 * The only place Trevana Focus rows become API responses. Progress and
 * streaks are computed here from the rows (they're never stored).
 */
import {
  type CoachMessageDto,
  type FocusPlanDto,
  type ProfileFactDto,
  type ProposedGoalDto,
  type RecommendationDto,
  recommendationSchema,
} from "@trevana/focus-contracts";
import type { GoalChangeDto, GoalDto, GoalEntryDto, PlanItemDto } from "@trevana/focus-contracts";
import type { PlainDate, RecurrenceRule } from "@trevana/domain";
import {
  type FocusPlan,
  type GoalSpec,
  type GoalUnit,
  type PlanItemSpec,
  type Streak,
  availableGoalActions,
  describeStep,
  type FactKind,
  type ProposedGoal,
  findTemplate,
  progressFor,
  templateRule,
} from "@trevana/focus-domain";
import type {
  FocusCoachMessage,
  FocusEntry,
  FocusGoal,
  FocusGoalChange,
  FocusPlanItem,
  FocusProfileFact,
  FocusSubscription,
} from "../../generated/prisma/client.js";
import { dbDateToPlain } from "../../lib/dates.js";

export type GoalWithPlan = FocusGoal & { planItems: FocusPlanItem[] };

export function toGoalSpec(goal: FocusGoal): GoalSpec {
  return {
    title: goal.title,
    shape: goal.shape,
    unit: goal.unit as GoalUnit,
    startValue: goal.startValue,
    targetValue: goal.targetValue,
    startDate: dbDateToPlain(goal.startDate),
    endDate: goal.endDate ? dbDateToPlain(goal.endDate) : null,
  };
}

export function toPlanItemSpec(item: FocusPlanItem): PlanItemSpec {
  return {
    id: item.id,
    goalId: item.goalId,
    title: item.title,
    recurrence: item.recurrence as unknown as RecurrenceRule,
    isKey: item.isKey,
    countsToward: item.countsToward,
    sortOrder: item.sortOrder,
    dueDate: item.dueDate ? dbDateToPlain(item.dueDate) : null,
  };
}

/** Plan items still in use on `today` (retired ones keep their history but leave the plan). */
export function currentPlanItems(
  items: readonly FocusPlanItem[],
  today: PlainDate,
): FocusPlanItem[] {
  return items
    .filter((i) => {
      const end = (i.recurrence as unknown as RecurrenceRule).endDate;
      return !end || end >= today;
    })
    .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.getTime() - b.createdAt.getTime());
}

/** A step's response. `doneOn`: when a one-time step was checked off. */
export function toPlanItemDto(item: FocusPlanItem, doneOn: PlainDate | null = null): PlanItemDto {
  const recurrence = item.recurrence as unknown as RecurrenceRule;
  const dueDate = item.dueDate ? dbDateToPlain(item.dueDate) : null;
  return {
    id: item.id,
    title: item.title,
    recurrence,
    when: describeStep(recurrence, dueDate),
    isKey: item.isKey,
    countsToward: item.countsToward,
    sortOrder: item.sortOrder,
    dueDate,
    doneOn: recurrence.freq === "ONCE" ? doneOn : null,
  };
}

/** The quick-log label: the template's, or a sensible one for the shape. */
export function logLabelFor(goal: FocusGoal): string | null {
  const fromTemplate = goal.templateId ? findTemplate(goal.templateId)?.logLabel : undefined;
  if (fromTemplate) return fromTemplate;
  switch (goal.shape) {
    case "REACH":
    case "MILESTONE":
      return "Log a result";
    case "UNDER_LIMIT":
      return "Log spending";
    case "COUNT_UP":
      return "Log progress";
    case "SELF_RATED":
      return "Rate this week";
    default:
      return null;
  }
}

export function toGoalDto(
  goal: GoalWithPlan,
  entries: readonly FocusEntry[],
  streak: Streak,
  today: PlainDate,
  /** Over the plan's limit (plans.ts goalsPausedByPlan). */
  pausedByPlan = false,
  /** When each one-time step was checked off. */
  oneOffDoneOn: ReadonlyMap<string, PlainDate> = new Map(),
): GoalDto {
  const progress = progressFor(
    toGoalSpec(goal),
    entries.map((e) => ({ date: dbDateToPlain(e.date), value: e.value })),
    today,
  );
  return {
    id: goal.id,
    templateId: goal.templateId,
    title: goal.title,
    shape: goal.shape,
    unit: goal.unit as GoalUnit,
    startValue: goal.startValue,
    targetValue: goal.targetValue,
    startDate: dbDateToPlain(goal.startDate),
    endDate: goal.endDate ? dbDateToPlain(goal.endDate) : null,
    status: goal.status,
    pausedByPlan,
    version: goal.version,
    availableActions: [...availableGoalActions(goal.status)],
    logLabel: logLabelFor(goal),
    progress: {
      ...progress,
      current: progress.current === null ? null : Math.round(progress.current * 100) / 100,
      series: progress.series.map((p) => ({
        date: p.date,
        value: Math.round(p.value * 100) / 100,
      })),
    },
    streak,
    planItems: currentPlanItems(goal.planItems, today).map((i) =>
      toPlanItemDto(i, oneOffDoneOn.get(i.id) ?? null),
    ),
    createdAt: goal.createdAt.toISOString(),
  };
}

export function toEntryDto(entry: FocusEntry): GoalEntryDto {
  return {
    id: entry.id,
    date: dbDateToPlain(entry.date),
    value: entry.value,
    note: entry.note,
    fromCheckIn: entry.checkInId !== null,
    createdAt: entry.createdAt.toISOString(),
  };
}

export function toChangeDto(change: FocusGoalChange): GoalChangeDto {
  return {
    id: change.id,
    field: change.field,
    from: change.fromValue,
    to: change.toValue,
    at: change.createdAt.toISOString(),
  };
}

/** The plan as the app sees it: today's plan, plus what's paid for and given, and the pause. */
export function toPlanDto(
  plan: FocusPlan,
  sub: FocusSubscription | null,
  activeGoals: number,
  now: Date,
): FocusPlanDto {
  const paid = sub?.tier && sub.expiresAt && sub.expiresAt > now ? sub : null;
  const gift = sub?.giftTier && sub.giftEndsAt && sub.giftEndsAt > now ? sub : null;
  return {
    tier: plan.tier,
    reason: plan.reason,
    endsAt: plan.endsAt?.toISOString() ?? null,
    maxActiveGoals: plan.maxActiveGoals,
    coachAllowanceCents: Math.round(plan.coachAllowanceMicros / 10_000),
    features: plan.features,
    paid:
      paid?.tier && paid.expiresAt
        ? {
            tier: paid.tier,
            interval: paid.interval === "year" ? "year" : "month",
            periodEndsAt: paid.expiresAt.toISOString(),
            willRenew: paid.willRenew,
          }
        : null,
    gift:
      gift?.giftTier && gift.giftEndsAt
        ? { tier: gift.giftTier, endsAt: gift.giftEndsAt.toISOString() }
        : null,
    goalsPausedByPlan: Math.max(0, activeGoals - plan.maxActiveGoals),
  };
}

// The coach

/** A goal's stored advice, or null (none, or not in the expected shape). */
export function toRecommendationDto(value: unknown): RecommendationDto | null {
  const parsed = recommendationSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function toProposedGoalDto(goal: ProposedGoal): ProposedGoalDto {
  return {
    title: goal.title,
    shape: goal.shape,
    unit: goal.unit,
    startValue: goal.startValue,
    targetValue: goal.targetValue,
    startDate: goal.startDate,
    endDate: goal.endDate,
    steps: goal.steps.map((step) => ({
      title: step.title,
      isKey: step.isKey,
      countsToward: step.countsToward,
      when: describeStep(templateRule(step, goal.startDate), step.dueDate ?? null),
    })),
    recommendation: goal.recommendation,
  };
}

/** A message's stored proposal (checked before it was saved). */
export function storedProposal(
  message: Pick<FocusCoachMessage, "proposal">,
): ProposedGoal[] | null {
  return Array.isArray(message.proposal) ? (message.proposal as unknown as ProposedGoal[]) : null;
}

export function toCoachMessageDto(message: FocusCoachMessage): CoachMessageDto {
  return {
    id: message.id,
    role: message.role,
    text: message.text,
    proposal: storedProposal(message)?.map(toProposedGoalDto) ?? null,
    createdAt: message.createdAt.toISOString(),
  };
}

export function toFactDto(fact: FocusProfileFact): ProfileFactDto {
  return {
    id: fact.id,
    kind: fact.kind as FactKind,
    text: fact.text,
    createdAt: fact.createdAt.toISOString(),
  };
}
