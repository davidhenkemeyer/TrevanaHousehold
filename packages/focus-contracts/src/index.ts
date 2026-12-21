/**
 * Trevana Focus's API schemas (routes under /v1/focus). Account-level schemas
 * (sign-in, the user, errors) are shared with the other apps in @trevana/contracts.
 */
import {
  idSchema,
  isoDateTimeSchema,
  plainDateSchema,
  recurrenceSchema,
  timeZoneSchema,
} from "@trevana/contracts";
import {
  BILLING_INTERVALS,
  COACH_MESSAGES_PER_DAY,
  FACT_KINDS,
  FOCUS_FEATURES,
  FOCUS_PLAN_TIERS,
  GOAL_ACTIONS,
  GOAL_SHAPES,
  GOAL_STATUSES,
  GOAL_UNITS,
  MAX_GOAL_TITLE_LENGTH,
  MAX_COACH_MESSAGE_LENGTH,
  MAX_GOAL_VALUE,
  MAX_PLAN_ITEM_TITLE_LENGTH,
  MAX_PLAN_ITEMS,
  PACES,
} from "@trevana/focus-domain";
import { z } from "zod";

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM (00:00–23:59)");
const valueSchema = z.number().finite().min(-MAX_GOAL_VALUE).max(MAX_GOAL_VALUE);

export const goalShapeSchema = z.enum(GOAL_SHAPES);
export const goalStatusSchema = z.enum(GOAL_STATUSES);
export const goalUnitSchema = z.enum(GOAL_UNITS);
export const goalActionSchema = z.enum(GOAL_ACTIONS);
export const paceSchema = z.enum(PACES);

export const goalParamsSchema = z.object({ goalId: idSchema });
export const planItemParamsSchema = z.object({ planItemId: idSchema });
export const entryParamsSchema = z.object({ entryId: idSchema });

// Profile and plan

export const focusPlanTierSchema = z.enum(FOCUS_PLAN_TIERS);
export const billingIntervalSchema = z.enum(BILLING_INTERVALS);

export const focusPlanSchema = z.object({
  /** Null once the trial is over without a plan: new goals and the coach wait for one. */
  tier: focusPlanTierSchema.nullable(),
  /** Where today's plan comes from (the best running one counts). */
  reason: z.enum(["TRIAL", "SUBSCRIPTION", "GIFT"]).nullable(),
  endsAt: isoDateTimeSchema.nullable(),
  maxActiveGoals: z.int(),
  /** The coach's monthly allowance, in US cents. */
  coachAllowanceCents: z.int(),
  features: z.record(z.enum(FOCUS_FEATURES), z.boolean()),
  /** The paid plan (Stripe), even while a trial or gift covers more; null if never bought or ended. */
  paid: z
    .object({
      tier: focusPlanTierSchema,
      interval: billingIntervalSchema,
      /** End of the paid period: when it renews, or when it ends if cancelled. */
      periodEndsAt: isoDateTimeSchema,
      willRenew: z.boolean(),
    })
    .nullable(),
  /** A running gift (a gift code), or null. */
  gift: z.object({ tier: focusPlanTierSchema, endsAt: isoDateTimeSchema }).nullable(),
  /** Active goals over the plan's limit: paused by the plan until it grows (nothing is deleted). */
  goalsPausedByPlan: z.int(),
});
export type FocusPlanDto = z.infer<typeof focusPlanSchema>;

// Billing (Stripe Checkout and the billing portal are Stripe's own pages)

const priceSchema = z.object({ amount: z.int(), currency: z.string() }).nullable();

/** GET /v1/focus/billing/prices. Not available: nothing is for sale (gift codes still work). */
export const focusPricesSchema = z.object({
  available: z.boolean(),
  prices: z.record(focusPlanTierSchema, z.object({ month: priceSchema, year: priceSchema })),
});
export type FocusPrices = z.infer<typeof focusPricesSchema>;

export const focusChoosePlanBodySchema = z.object({
  tier: focusPlanTierSchema,
  interval: billingIntervalSchema,
});
export type FocusChoosePlanBody = z.infer<typeof focusChoosePlanBodySchema>;

export const focusRedeemGiftBodySchema = z.object({
  /** XXXX-XXXX-XXXX; dashes, spaces, and case don't matter. */
  code: z
    .string()
    .trim()
    .max(40)
    .transform((c) => c.replace(/[\s-]/g, "").toUpperCase())
    .pipe(z.string().min(1, "Enter the code")),
});

export const focusRedirectSchema = z.object({ url: z.url() });

/** GET /v1/focus/profile. `profile` is null until the person starts using Focus. */
export const focusProfileResponseSchema = z.object({
  profile: z
    .object({
      timeZone: z.string(),
      digestTime: z.string(),
      digestEmail: z.boolean(),
      ageConfirmedAt: isoDateTimeSchema,
      plan: focusPlanSchema,
      activeGoals: z.int(),
    })
    .nullable(),
});
export type FocusProfileResponse = z.infer<typeof focusProfileResponseSchema>;
export type FocusProfile = NonNullable<FocusProfileResponse["profile"]>;

/**
 * PATCH /v1/focus/profile. The first call creates the profile and needs
 * `timeZone` and `ageConfirmed: true` (Focus is for adults); it starts the trial.
 */
export const updateFocusProfileBodySchema = z.strictObject({
  timeZone: timeZoneSchema.optional(),
  digestTime: timeSchema.optional(),
  digestEmail: z.boolean().optional(),
  ageConfirmed: z.literal(true).optional(),
});
export type UpdateFocusProfileBody = z.infer<typeof updateFocusProfileBodySchema>;

// Templates

export const goalTemplateSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  shape: goalShapeSchema,
  unit: goalUnitSchema,
  targetValue: z.number(),
  /** The target is added to the start value ("-15" for "lose 15 pounds"). */
  targetIsChange: z.boolean(),
  startValue: z.number().nullable(),
  /** For a goal starting today, in the person's time zone. */
  startDate: plainDateSchema,
  endDate: plainDateSchema.nullable(),
  startLabel: z.string().nullable(),
  logLabel: z.string().nullable(),
  plan: z.array(
    z.object({
      title: z.string(),
      isKey: z.boolean(),
      countsToward: z.boolean(),
      when: z.string(),
    }),
  ),
});
export type GoalTemplateDto = z.infer<typeof goalTemplateSchema>;

export const goalTemplatesSchema = z.object({ templates: z.array(goalTemplateSchema) });
export type GoalTemplates = z.infer<typeof goalTemplatesSchema>;

// Goals

export const streakSchema = z.object({
  current: z.int(),
  best: z.int(),
  freezes: z.int(),
  doneToday: z.boolean(),
});
export type StreakDto = z.infer<typeof streakSchema>;

const chartPointSchema = z.object({ date: plainDateSchema, value: z.number() });

export const goalProgressSchema = z.object({
  percent: z.int(),
  pace: paceSchema,
  summary: z.string(),
  paceText: z.string(),
  current: z.number().nullable(),
  series: z.array(chartPointSchema),
  paceLine: z.object({ from: chartPointSchema, to: chartPointSchema }).nullable(),
});
export type GoalProgressDto = z.infer<typeof goalProgressSchema>;

export const planItemSchema = z.object({
  id: idSchema,
  title: z.string(),
  recurrence: recurrenceSchema,
  /** "Every day", "Mon, Wed, Fri", "Once, by Jan 10, 2027". */
  when: z.string(),
  isKey: z.boolean(),
  countsToward: z.boolean(),
  sortOrder: z.int(),
  /** One-time steps (freq ONCE): done by this day, if set. */
  dueDate: plainDateSchema.nullable(),
  /** One-time steps: the day it was checked off, or null. */
  doneOn: plainDateSchema.nullable(),
});
export type PlanItemDto = z.infer<typeof planItemSchema>;

export const goalSchema = z.object({
  id: idSchema,
  templateId: z.string().nullable(),
  title: z.string(),
  shape: goalShapeSchema,
  unit: goalUnitSchema,
  startValue: z.number().nullable(),
  targetValue: z.number().nullable(),
  startDate: plainDateSchema,
  endDate: plainDateSchema.nullable(),
  status: goalStatusSchema,
  /** ACTIVE, but over the plan's limit: off Today, no check-ins, until the plan grows or another goal is paused. */
  pausedByPlan: z.boolean(),
  version: z.int(),
  availableActions: z.array(goalActionSchema),
  /** The quick-log button's label ("Log weight"), or null when check-offs are enough. */
  logLabel: z.string().nullable(),
  progress: goalProgressSchema,
  streak: streakSchema,
  planItems: z.array(planItemSchema),
  createdAt: isoDateTimeSchema,
});
export type GoalDto = z.infer<typeof goalSchema>;

export const goalListSchema = z.object({ goals: z.array(goalSchema), plan: focusPlanSchema });
export type GoalList = z.infer<typeof goalListSchema>;

export const goalEntrySchema = z.object({
  id: idSchema,
  date: plainDateSchema,
  value: z.number(),
  note: z.string().nullable(),
  /** Logged by checking off a step (undo the check-off to remove it). */
  fromCheckIn: z.boolean(),
  createdAt: isoDateTimeSchema,
});
export type GoalEntryDto = z.infer<typeof goalEntrySchema>;

export const goalChangeSchema = z.object({
  id: idSchema,
  field: z.string(),
  from: z.string().nullable(),
  to: z.string().nullable(),
  at: isoDateTimeSchema,
});
export type GoalChangeDto = z.infer<typeof goalChangeSchema>;

/** The coach's advice on a goal: the approach, why it fits, and what matters most. */
export const recommendationSchema = z.object({
  approach: z.string(),
  why: z.string(),
  keyActions: z.array(z.string()),
});
export type RecommendationDto = z.infer<typeof recommendationSchema>;

/** GET /v1/focus/goals/:goalId: the goal with its log and its change history. */
export const goalDetailSchema = z.object({
  goal: goalSchema,
  /** The coach's advice, for goals started with the coach. */
  recommendation: recommendationSchema.nullable(),
  entries: z.array(goalEntrySchema),
  changes: z.array(goalChangeSchema),
});
export type GoalDetail = z.infer<typeof goalDetailSchema>;

const planItemInputSchema = z.strictObject({
  title: z.string().trim().min(1).max(MAX_PLAN_ITEM_TITLE_LENGTH),
  recurrence: recurrenceSchema,
  isKey: z.boolean().optional(),
  countsToward: z.boolean().optional(),
  /** One-time steps (freq ONCE) only: done by this day. Null clears it. */
  dueDate: plainDateSchema.nullable().optional(),
});

/**
 * POST /v1/focus/goals. With a template and no `planItems`, the goal starts
 * with the template's plan.
 */
export const createGoalBodySchema = z.strictObject({
  templateId: z.string().max(40).optional(),
  title: z.string().trim().min(1).max(MAX_GOAL_TITLE_LENGTH),
  shape: goalShapeSchema,
  unit: goalUnitSchema,
  startValue: valueSchema.nullable(),
  targetValue: valueSchema.nullable(),
  startDate: plainDateSchema,
  endDate: plainDateSchema.nullable(),
  planItems: z.array(planItemInputSchema).max(MAX_PLAN_ITEMS).optional(),
});
export type CreateGoalBody = z.infer<typeof createGoalBodySchema>;

/** PATCH /v1/focus/goals/:goalId. The shape and start date can't change. */
export const updateGoalBodySchema = z.strictObject({
  version: z.int(),
  title: z.string().trim().min(1).max(MAX_GOAL_TITLE_LENGTH).optional(),
  unit: goalUnitSchema.optional(),
  startValue: valueSchema.nullable().optional(),
  targetValue: valueSchema.nullable().optional(),
  endDate: plainDateSchema.nullable().optional(),
});
export type UpdateGoalBody = z.infer<typeof updateGoalBodySchema>;

export const goalActionBodySchema = z.strictObject({ action: goalActionSchema, version: z.int() });
export type GoalActionBody = z.infer<typeof goalActionBodySchema>;

export const createPlanItemBodySchema = planItemInputSchema;
export type CreatePlanItemBody = z.infer<typeof createPlanItemBodySchema>;

export const updatePlanItemBodySchema = planItemInputSchema.partial().extend({
  sortOrder: z.int().min(0).max(1000).optional(),
});
export type UpdatePlanItemBody = z.infer<typeof updatePlanItemBodySchema>;

export const createEntryBodySchema = z.strictObject({
  date: plainDateSchema,
  value: valueSchema,
  note: z.string().trim().max(200).optional(),
});
export type CreateEntryBody = z.infer<typeof createEntryBodySchema>;

export const checkInBodySchema = z.strictObject({ planItemId: idSchema, date: plainDateSchema });
export type CheckInBody = z.infer<typeof checkInBodySchema>;

// Today

export const todayItemSchema = z.object({
  planItemId: idSchema,
  title: z.string(),
  isKey: z.boolean(),
  done: z.boolean(),
  /** A one-time step: on Today from its start until it's done. */
  oneOff: z.boolean(),
  /** One-time steps: done by this day, if set. */
  dueDate: plainDateSchema.nullable(),
  /** Past its due date and not done (shown gently, never a penalty). */
  overdue: z.boolean(),
});
export type TodayItem = z.infer<typeof todayItemSchema>;

export const todaySchema = z.object({
  date: plainDateSchema,
  streak: streakSchema,
  goals: z.array(
    z.object({
      goalId: idSchema,
      title: z.string(),
      shape: goalShapeSchema,
      unit: goalUnitSchema,
      logLabel: z.string().nullable(),
      pace: paceSchema,
      paceText: z.string(),
      summary: z.string(),
      percent: z.int(),
      streak: streakSchema,
      items: z.array(todayItemSchema),
    }),
  ),
});
export type FocusToday = z.infer<typeof todaySchema>;

export const todayQuerySchema = z.object({ date: plainDateSchema.optional() });

/** POST and DELETE /v1/focus/check-ins answer with the step's new state. */
export const checkInResponseSchema = z.object({ done: z.boolean() });

// The coach (stage 2)

/**
 * What the model must answer each turn (its structured output). Kept to
 * plain JSON types, because the model's output format supports only a
 * subset of JSON Schema: every field is required (null when unused), and
 * dates, lengths and numbers are checked afterwards by the domain rules
 * (checkProposals in @trevana/focus-domain), never trusted as-is.
 */
export const coachStepOutputSchema = z.object({
  title: z.string(),
  freq: z.enum(["DAILY", "WEEKLY", "ONCE"]),
  /** WEEKLY: weekdays, 0 (Sunday) to 6 (Saturday). DAILY and ONCE: null. */
  byWeekday: z.array(z.number()).nullable(),
  /** ONCE: done by this day (YYYY-MM-DD), or null. Others: null. */
  dueDate: z.string().nullable(),
  isKey: z.boolean(),
  countsToward: z.boolean(),
});

export const coachGoalOutputSchema = z.object({
  title: z.string(),
  shape: goalShapeSchema,
  unit: goalUnitSchema,
  startValue: z.number().nullable(),
  targetValue: z.number().nullable(),
  /** YYYY-MM-DD. */
  startDate: z.string(),
  endDate: z.string().nullable(),
  steps: z.array(coachStepOutputSchema),
  recommendation: recommendationSchema,
});
export type CoachGoalOutput = z.infer<typeof coachGoalOutputSchema>;

export const coachTurnSchema = z.object({
  /** What the person sees: a question or two, or the proposal explained. */
  reply: z.string(),
  /** Facts about the person learned in this turn (not ones already known). */
  newFacts: z.array(
    z.object({ kind: z.enum(FACT_KINDS), text: z.string(), noWeightTargets: z.boolean() }),
  ),
  /** Null while still asking. Several goals when the person asked for several things. */
  proposal: z.object({ goals: z.array(coachGoalOutputSchema) }).nullable(),
});
export type CoachTurn = z.infer<typeof coachTurnSchema>;

export const factKindSchema = z.enum(FACT_KINDS);

export const proposedGoalSchema = z.object({
  title: z.string(),
  shape: goalShapeSchema,
  unit: goalUnitSchema,
  startValue: z.number().nullable(),
  targetValue: z.number().nullable(),
  startDate: plainDateSchema,
  endDate: plainDateSchema.nullable(),
  steps: z.array(
    z.object({
      title: z.string(),
      isKey: z.boolean(),
      countsToward: z.boolean(),
      /** "Every day", "Mon, Wed, Fri". */
      when: z.string(),
    }),
  ),
  recommendation: recommendationSchema,
});
export type ProposedGoalDto = z.infer<typeof proposedGoalSchema>;

export const coachMessageSchema = z.object({
  id: idSchema,
  role: z.enum(["PERSON", "COACH"]),
  text: z.string(),
  /** The goals the coach proposes (several when the person picks one). */
  proposal: z.array(proposedGoalSchema).nullable(),
  createdAt: isoDateTimeSchema,
});
export type CoachMessageDto = z.infer<typeof coachMessageSchema>;

export const coachThreadSchema = z.object({
  id: idSchema,
  status: z.enum(["OPEN", "DONE"]),
  /** The goal started from this chat, once there is one. */
  goalId: idSchema.nullable(),
  messages: z.array(coachMessageSchema),
  /** Messages left today (fair use: COACH_MESSAGES_PER_DAY). */
  messagesLeftToday: z.int().min(0).max(COACH_MESSAGES_PER_DAY),
});
export type CoachThread = z.infer<typeof coachThreadSchema>;

export const coachThreadParamsSchema = z.object({ threadId: idSchema });
export const factParamsSchema = z.object({ factId: idSchema });

const coachMessageTextSchema = z.string().trim().min(1).max(MAX_COACH_MESSAGE_LENGTH);

/** POST /v1/focus/coach/threads: start a setup chat, optionally from an example goal. */
export const startCoachThreadBodySchema = z.strictObject({
  message: coachMessageTextSchema,
  templateId: z.string().max(40).optional(),
});
export type StartCoachThreadBody = z.infer<typeof startCoachThreadBodySchema>;

/** POST /v1/focus/coach/threads/:threadId/messages */
export const coachMessageBodySchema = z.strictObject({ message: coachMessageTextSchema });
export type CoachMessageBody = z.infer<typeof coachMessageBodySchema>;

/** POST /v1/focus/coach/threads/:threadId/start: start one of a message's proposed goals. */
export const startProposedGoalBodySchema = z.strictObject({
  messageId: idSchema,
  option: z.int().min(0).max(3).default(0),
});
export type StartProposedGoalBody = z.input<typeof startProposedGoalBodySchema>;

export const profileFactSchema = z.object({
  id: idSchema,
  kind: factKindSchema,
  text: z.string(),
  createdAt: isoDateTimeSchema,
});
export type ProfileFactDto = z.infer<typeof profileFactSchema>;

/** GET /v1/focus/coach/facts: what the coach knows about you. */
export const profileFactsSchema = z.object({ facts: z.array(profileFactSchema) });
export type ProfileFacts = z.infer<typeof profileFactsSchema>;
