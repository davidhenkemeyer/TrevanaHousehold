/**
 * Trevana Focus goals, their plans, and their logs.
 *
 * Each goal belongs to one person and is only ever visible to them: any other
 * id gets 404 (GOAL_NOT_FOUND). Goals are checked by focus-domain's
 * validateGoal before they're saved, edits are versioned (STALE_GOAL) and
 * recorded in FocusGoalChange, and the start date never changes, so progress
 * is always measured from the original start.
 */
import type {
  CreateEntryBody,
  CreateGoalBody,
  CreatePlanItemBody,
  GoalActionBody,
  GoalDetail,
  GoalDto,
  GoalEntryDto,
  GoalList,
  GoalTemplates,
  PlanItemDto,
  UpdateGoalBody,
  UpdatePlanItemBody,
} from "@trevana/focus-contracts";
import { toRecurrenceRule } from "@trevana/contracts";
import {
  type PlainDate,
  type RecurrenceRule,
  addDays,
  compareDates,
  describeRecurrence,
} from "@trevana/domain";
import {
  GOAL_TEMPLATES,
  type GoalSpec,
  type GoalUnit,
  MAX_PLAN_ITEMS,
  RATING_MAX,
  RATING_MIN,
  applyGoalAction,
  computeStreaks,
  EMPTY_STREAK,
  findTemplate,
  isOneOff,
  retiredRule,
  streakWindow,
  templateEndDate,
  templateRule,
  validateGoal,
  validatePlanItem,
} from "@trevana/focus-domain";
import type { Deps } from "../../deps.js";
import { AppError, badRequest, conflict, notFound } from "../../errors.js";
import type { FocusEntry, FocusGoal, FocusProfile, Prisma } from "../../generated/prisma/client.js";
import { dbDateToPlain, plainToDbDate } from "../../lib/dates.js";
import { focusPlanDto, goalsPausedByPlan, requireRoomForGoal } from "./plans.js";
import { requireProfile, todayFor } from "./profile.js";
import {
  type GoalWithPlan,
  currentPlanItems,
  toChangeDto,
  toEntryDto,
  toGoalDto,
  toGoalSpec,
  toPlanItemDto,
  toPlanItemSpec,
  toRecommendationDto,
} from "./views.js";

type FocusDeps = Pick<Deps, "db" | "now">;
type DbOrTx = Deps["db"] | Prisma.TransactionClient;

/** How many log entries the goal page shows. */
const ENTRIES_SHOWN = 200;
/** How far back a check-off or entry may be added (catching up after a busy week). */
export const BACKFILL_DAYS = 7;

// Loading and views

/**
 * Goals with their plans, entries, and the check-ins streaks need.
 * `pausedByPlan`: active goals over the plan's limit (plans.ts
 * goalsPausedByPlan); they count as paused for streaks and views.
 */
export async function loadGoalState(
  db: DbOrTx,
  userId: string,
  today: PlainDate,
  pausedByPlan: ReadonlySet<string> = new Set(),
) {
  const goals = await db.focusGoal.findMany({
    where: { userId },
    include: { planItems: true },
    orderBy: { createdAt: "asc" },
  });
  if (goals.length === 0) {
    return {
      goals,
      entries: new Map<string, FocusEntry[]>(),
      checkIns: [],
      oneOffDoneOn: new Map<string, PlainDate>(),
      pausedByPlan,
    };
  }
  const ids = goals.map((g) => g.id);
  const entries = await db.focusEntry.findMany({
    where: { goalId: { in: ids } },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
  });
  const earliest = goals
    .map((g) => dbDateToPlain(g.startDate))
    .reduce((a, b) => (compareDates(a, b) <= 0 ? a : b));
  const window = streakWindow(today, earliest);
  const checkIns = await db.focusCheckIn.findMany({
    where: {
      planItem: { goalId: { in: ids } },
      date: { gte: plainToDbDate(window.from), lte: plainToDbDate(window.to) },
    },
    select: { planItemId: true, date: true },
  });
  // One-time steps: when each was done, however long ago (outside the
  // streak window too), so a step finished months back never returns.
  const oneOffIds = goals.flatMap((g) =>
    g.planItems.filter((i) => isOneOff(toPlanItemSpec(i))).map((i) => i.id),
  );
  const oneOffDone = oneOffIds.length
    ? await db.focusCheckIn.findMany({
        where: { planItemId: { in: oneOffIds } },
        select: { planItemId: true, date: true },
        orderBy: { date: "asc" },
      })
    : [];
  const oneOffDoneOn = new Map<string, PlainDate>();
  for (const c of oneOffDone) {
    if (!oneOffDoneOn.has(c.planItemId)) oneOffDoneOn.set(c.planItemId, dbDateToPlain(c.date));
  }
  const byGoal = new Map<string, FocusEntry[]>();
  for (const e of entries) byGoal.set(e.goalId, [...(byGoal.get(e.goalId) ?? []), e]);
  return {
    goals,
    entries: byGoal,
    checkIns: checkIns.map((c) => ({ planItemId: c.planItemId, date: dbDateToPlain(c.date) })),
    oneOffDoneOn,
    pausedByPlan,
  };
}

export type GoalState = Awaited<ReturnType<typeof loadGoalState>>;

/** Active and covered by the plan: shown on Today, in the email, and open to check-offs. */
export function isLive(state: Pick<GoalState, "pausedByPlan">, goal: FocusGoal): boolean {
  return goal.status === "ACTIVE" && !state.pausedByPlan.has(goal.id);
}

/** The caller's goals, loaded with the plan's pause applied. */
export async function loadGoalStateFor(deps: FocusDeps, profile: FocusProfile, today: PlainDate) {
  const paused = await goalsPausedByPlan(deps.db, profile, deps.now());
  return loadGoalState(deps.db, profile.userId, today, paused);
}

/** Every goal's response, with progress and streaks computed. */
export function goalDtos(state: GoalState, today: PlainDate): GoalDto[] {
  const { byGoal } = streaksOf(state, today);
  return state.goals.map((g) =>
    toGoalDto(
      g,
      state.entries.get(g.id) ?? [],
      byGoal.get(g.id) ?? EMPTY_STREAK,
      today,
      state.pausedByPlan.has(g.id),
      state.oneOffDoneOn,
    ),
  );
}

export function streaksOf(state: GoalState, today: PlainDate) {
  return computeStreaks(
    state.goals.map((g) => ({
      id: g.id,
      startDate: dbDateToPlain(g.startDate),
      endDate: g.endDate ? dbDateToPlain(g.endDate) : null,
      active: isLive(state, g),
    })),
    state.goals.flatMap((g) => g.planItems.map(toPlanItemSpec)),
    state.checkIns,
    today,
  );
}

/** The goal, if it's the caller's; 404 otherwise. */
async function requireGoal(db: DbOrTx, userId: string, goalId: string): Promise<GoalWithPlan> {
  const goal = await db.focusGoal.findUnique({
    where: { id: goalId },
    include: { planItems: true },
  });
  if (!goal || goal.userId !== userId) throw notFound("GOAL_NOT_FOUND", "Goal not found.");
  return goal;
}

async function goalDto(deps: FocusDeps, profile: FocusProfile, goalId: string): Promise<GoalDto> {
  const today = todayFor(profile, deps.now());
  const state = await loadGoalStateFor(deps, profile, today);
  const dto = goalDtos(state, today).find((g) => g.id === goalId);
  if (!dto) throw notFound("GOAL_NOT_FOUND", "Goal not found.");
  return dto;
}

/** A one-time step's due date must be by the goal's end, when it has one. */
function dueDateProblems(dueDate: PlainDate | null, goalEnd: PlainDate | null): string[] {
  if (!dueDate || !goalEnd || compareDates(dueDate, goalEnd) <= 0) return [];
  return ["Pick a due date by the goal's end."];
}

function invalidGoal(problems: { field: string; message: string }[]): AppError {
  return new AppError(400, "INVALID_GOAL", problems[0]?.message ?? "Check the goal.", { problems });
}

// Templates

export async function listTemplates(deps: FocusDeps, userId: string): Promise<GoalTemplates> {
  const profile = await requireProfile(deps, userId);
  const start = todayFor(profile, deps.now());
  return {
    templates: GOAL_TEMPLATES.map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      shape: t.shape,
      unit: t.unit,
      targetValue: t.targetValue,
      targetIsChange: t.targetIsChange ?? false,
      startValue: t.startValue ?? null,
      startDate: start,
      endDate: templateEndDate(t, start),
      startLabel: t.startLabel ?? null,
      logLabel: t.logLabel ?? null,
      plan: t.plan.map((item) => ({
        title: item.title,
        isKey: item.isKey,
        countsToward: item.countsToward,
        when: describeRecurrence(templateRule(item, start)),
      })),
    })),
  };
}

// Goals

export async function listGoals(deps: FocusDeps, userId: string): Promise<GoalList> {
  const profile = await requireProfile(deps, userId);
  const today = todayFor(profile, deps.now());
  const state = await loadGoalStateFor(deps, profile, today);
  return { goals: goalDtos(state, today), plan: await focusPlanDto(deps.db, profile, deps.now()) };
}

export async function getGoal(
  deps: FocusDeps,
  userId: string,
  goalId: string,
): Promise<GoalDetail> {
  const profile = await requireProfile(deps, userId);
  const goal = await requireGoal(deps.db, userId, goalId);
  const [entries, changes] = [
    await deps.db.focusEntry.findMany({
      where: { goalId },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: ENTRIES_SHOWN,
    }),
    await deps.db.focusGoalChange.findMany({ where: { goalId }, orderBy: { createdAt: "desc" } }),
  ];
  return {
    goal: await goalDto(deps, profile, goalId),
    recommendation: toRecommendationDto(goal.recommendation),
    entries: entries.map(toEntryDto),
    changes: changes.map(toChangeDto),
  };
}

export async function createGoal(
  deps: FocusDeps,
  userId: string,
  body: CreateGoalBody,
): Promise<GoalDto> {
  const profile = await requireProfile(deps, userId);
  const template = body.templateId ? findTemplate(body.templateId) : undefined;
  if (body.templateId && !template)
    throw badRequest("UNKNOWN_TEMPLATE", "That example goal doesn't exist.");
  const spec: GoalSpec = {
    title: body.title,
    shape: body.shape,
    unit: body.unit,
    startValue: body.startValue,
    targetValue: body.targetValue,
    startDate: body.startDate,
    endDate: body.endDate,
  };
  const problems = validateGoal(spec);
  if (problems.length) throw invalidGoal(problems);
  const today = todayFor(profile, deps.now());
  if (compareDates(spec.startDate, addDays(today, -BACKFILL_DAYS)) < 0) {
    throw invalidGoal([{ field: "startDate", message: "Start within the last week, or later." }]);
  }

  const items: {
    title: string;
    recurrence: RecurrenceRule;
    isKey: boolean;
    countsToward: boolean;
    dueDate: PlainDate | null;
  }[] = body.planItems
    ? body.planItems.map((i) => ({
        title: i.title,
        recurrence: toRecurrenceRule(i.recurrence),
        isKey: i.isKey ?? false,
        countsToward: i.countsToward ?? false,
        dueDate: i.dueDate ?? null,
      }))
    : (template?.plan ?? []).map((i) => ({
        title: i.title,
        recurrence: templateRule(i, spec.startDate),
        isKey: i.isKey,
        countsToward: i.countsToward,
        dueDate: i.dueDate ?? null,
      }));
  for (const item of items) {
    const itemProblems = [
      ...validatePlanItem(item),
      ...dueDateProblems(item.dueDate, spec.endDate),
    ];
    if (itemProblems.length) throw badRequest("INVALID_PLAN_ITEM", itemProblems[0]!);
  }

  const goal = await deps.db.$transaction(async (tx) => {
    await requireRoomForGoal(tx, profile, deps.now());
    const created = await tx.focusGoal.create({
      data: {
        userId,
        templateId: template?.id ?? null,
        title: spec.title.trim(),
        shape: spec.shape,
        unit: spec.unit,
        startValue: spec.startValue,
        targetValue: spec.targetValue,
        startDate: plainToDbDate(spec.startDate),
        endDate: spec.endDate ? plainToDbDate(spec.endDate) : null,
      },
    });
    let order = 0;
    for (const item of items) {
      await tx.focusPlanItem.create({
        data: {
          goalId: created.id,
          title: item.title.trim(),
          recurrence: item.recurrence as unknown as Prisma.InputJsonValue,
          isKey: item.isKey,
          countsToward: item.countsToward,
          dueDate: item.dueDate ? plainToDbDate(item.dueDate) : null,
          sortOrder: order++,
        },
      });
    }
    return created;
  });
  return goalDto(deps, profile, goal.id);
}

/** How a goal's fields read in its history. */
function describeValue(field: string, goal: FocusGoal | GoalSpec): string | null {
  switch (field) {
    case "endDate": {
      const v = goal.endDate;
      return v === null ? null : v instanceof Date ? dbDateToPlain(v) : v;
    }
    case "startValue":
    case "targetValue": {
      const v = goal[field];
      return v === null ? null : String(v);
    }
    default:
      return String(goal[field as "title" | "unit"]);
  }
}

export async function updateGoal(
  deps: FocusDeps,
  userId: string,
  goalId: string,
  body: UpdateGoalBody,
): Promise<GoalDto> {
  const profile = await requireProfile(deps, userId);
  const goal = await requireGoal(deps.db, userId, goalId);
  if (goal.version !== body.version) throw staleGoal();
  const before = toGoalSpec(goal);
  const after: GoalSpec = {
    ...before,
    ...(body.title !== undefined && { title: body.title }),
    ...(body.unit !== undefined && { unit: body.unit }),
    ...(body.startValue !== undefined && { startValue: body.startValue }),
    ...(body.targetValue !== undefined && { targetValue: body.targetValue }),
    ...(body.endDate !== undefined && { endDate: body.endDate }),
  };
  const problems = validateGoal(after);
  if (problems.length) throw invalidGoal(problems);

  const fields = ["title", "unit", "startValue", "targetValue", "endDate"] as const;
  const changed = fields.filter((f) => describeValue(f, before) !== describeValue(f, after));
  if (changed.length === 0) return goalDto(deps, profile, goalId);

  await deps.db.$transaction(async (tx) => {
    const updated = await tx.focusGoal.updateMany({
      where: { id: goalId, version: body.version },
      data: {
        title: after.title.trim(),
        unit: after.unit,
        startValue: after.startValue,
        targetValue: after.targetValue,
        endDate: after.endDate ? plainToDbDate(after.endDate) : null,
        version: { increment: 1 },
      },
    });
    if (updated.count === 0) throw staleGoal();
    for (const field of changed) {
      await tx.focusGoalChange.create({
        data: {
          goalId,
          field,
          fromValue: describeValue(field, before),
          toValue: describeValue(field, after),
        },
      });
    }
  });
  return goalDto(deps, profile, goalId);
}

const staleGoal = () =>
  conflict("STALE_GOAL", "This goal changed since you opened it. Reload and try again.");

export async function goalAction(
  deps: FocusDeps,
  userId: string,
  goalId: string,
  body: GoalActionBody,
): Promise<GoalDto> {
  const profile = await requireProfile(deps, userId);
  const goal = await requireGoal(deps.db, userId, goalId);
  if (goal.version !== body.version) throw staleGoal();
  const next = applyGoalAction(goal.status, body.action);
  if (!next) throw conflict("ACTION_NOT_ALLOWED", `You can't ${body.action} this goal now.`);
  await deps.db.$transaction(async (tx) => {
    if (next === "ACTIVE") await requireRoomForGoal(tx, profile, deps.now());
    const updated = await tx.focusGoal.updateMany({
      where: { id: goalId, version: body.version },
      data: { status: next, version: { increment: 1 } },
    });
    if (updated.count === 0) throw staleGoal();
    await tx.focusGoalChange.create({
      data: { goalId, field: "status", fromValue: goal.status, toValue: next },
    });
  });
  return goalDto(deps, profile, goalId);
}

// Plan items

async function requirePlanItem(db: DbOrTx, userId: string, planItemId: string) {
  const item = await db.focusPlanItem.findUnique({
    where: { id: planItemId },
    include: { goal: true },
  });
  if (!item || item.goal.userId !== userId)
    throw notFound("PLAN_ITEM_NOT_FOUND", "Step not found.");
  return item;
}

export async function createPlanItem(
  deps: FocusDeps,
  userId: string,
  goalId: string,
  body: CreatePlanItemBody,
): Promise<PlanItemDto> {
  const profile = await requireProfile(deps, userId);
  const goal = await requireGoal(deps.db, userId, goalId);
  const today = todayFor(profile, deps.now());
  const current = currentPlanItems(goal.planItems, today);
  if (current.length >= MAX_PLAN_ITEMS) {
    throw conflict("PLAN_FULL", `A plan can have up to ${MAX_PLAN_ITEMS} steps.`);
  }
  const recurrence = toRecurrenceRule(body.recurrence);
  const dueDate = body.dueDate ?? null;
  const problems = [
    ...validatePlanItem({
      title: body.title,
      recurrence,
      isKey: body.isKey ?? false,
      countsToward: body.countsToward ?? false,
      dueDate,
    }),
    ...dueDateProblems(dueDate, goal.endDate ? dbDateToPlain(goal.endDate) : null),
  ];
  if (problems.length) throw badRequest("INVALID_PLAN_ITEM", problems[0]!);
  const item = await deps.db.focusPlanItem.create({
    data: {
      goalId,
      title: body.title.trim(),
      recurrence: recurrence as unknown as Prisma.InputJsonValue,
      isKey: body.isKey ?? false,
      countsToward: body.countsToward ?? false,
      dueDate: dueDate ? plainToDbDate(dueDate) : null,
      sortOrder: Math.max(-1, ...current.map((i) => i.sortOrder)) + 1,
    },
  });
  return toPlanItemDto(item);
}

/**
 * Edits a step. A new schedule for a step with history retires the old step
 * (it ends yesterday) and starts a new one today, so past days and streaks
 * stay as they were.
 */
export async function updatePlanItem(
  deps: FocusDeps,
  userId: string,
  planItemId: string,
  body: UpdatePlanItemBody,
): Promise<PlanItemDto> {
  const profile = await requireProfile(deps, userId);
  const item = await requirePlanItem(deps.db, userId, planItemId);
  const today = todayFor(profile, deps.now());
  const oldRule = item.recurrence as unknown as RecurrenceRule;
  const newRule = body.recurrence ? toRecurrenceRule(body.recurrence) : oldRule;
  if ((oldRule.freq === "ONCE") !== (newRule.freq === "ONCE")) {
    throw badRequest(
      "STEP_KIND_CHANGE",
      "A step can't switch between one-time and repeating. Remove it and add a new one.",
    );
  }
  const title = body.title?.trim() ?? item.title;
  const dueDate =
    body.dueDate !== undefined ? body.dueDate : item.dueDate ? dbDateToPlain(item.dueDate) : null;
  const data = {
    title,
    isKey: body.isKey ?? item.isKey,
    countsToward: body.countsToward ?? item.countsToward,
    sortOrder: body.sortOrder ?? item.sortOrder,
    dueDate: dueDate ? plainToDbDate(dueDate) : null,
  };
  const problems = [
    ...validatePlanItem({
      title,
      recurrence: newRule,
      isKey: data.isKey,
      countsToward: data.countsToward,
      dueDate,
    }),
    ...dueDateProblems(dueDate, item.goal.endDate ? dbDateToPlain(item.goal.endDate) : null),
  ];
  if (problems.length) throw badRequest("INVALID_PLAN_ITEM", problems[0]!);

  // A one-time step has no routine to keep a history of: edit it in place.
  const ruleChanged = JSON.stringify(newRule) !== JSON.stringify(oldRule);
  const hasHistory =
    ruleChanged &&
    newRule.freq !== "ONCE" &&
    (await deps.db.focusCheckIn.count({
      where: { planItemId, date: { lt: plainToDbDate(today) } },
    })) > 0;
  const retired = hasHistory ? retiredRule(oldRule, today) : null;
  if (!retired) {
    const updated = await deps.db.focusPlanItem.update({
      where: { id: planItemId },
      data: { ...data, recurrence: newRule as unknown as Prisma.InputJsonValue },
    });
    return toPlanItemDto(updated);
  }
  const replacement = await deps.db.$transaction(async (tx) => {
    await tx.focusPlanItem.update({
      where: { id: planItemId },
      data: { recurrence: retired as unknown as Prisma.InputJsonValue },
    });
    const startsToday =
      compareDates(newRule.startDate as PlainDate, today) < 0
        ? { ...newRule, startDate: today }
        : newRule;
    // Today's check-in moves to the new step, so finishing it isn't lost.
    const created = await tx.focusPlanItem.create({
      data: {
        ...data,
        goalId: item.goalId,
        recurrence: startsToday as unknown as Prisma.InputJsonValue,
      },
    });
    await tx.focusCheckIn.updateMany({
      where: { planItemId, date: { gte: plainToDbDate(today) } },
      data: { planItemId: created.id },
    });
    return created;
  });
  return toPlanItemDto(replacement);
}

/** Removes a step. One with history is retired instead, so past days keep it. */
export async function deletePlanItem(
  deps: FocusDeps,
  userId: string,
  planItemId: string,
): Promise<void> {
  const profile = await requireProfile(deps, userId);
  const item = await requirePlanItem(deps.db, userId, planItemId);
  const today = todayFor(profile, deps.now());
  const rule = item.recurrence as unknown as RecurrenceRule;
  // A one-time step goes outright, done or not: it's in no streak or progress.
  const past =
    rule.freq === "ONCE"
      ? 0
      : await deps.db.focusCheckIn.count({
          where: { planItemId, date: { lt: plainToDbDate(today) } },
        });
  const retired = past > 0 ? retiredRule(rule, today) : null;
  if (!retired) {
    await deps.db.focusPlanItem.delete({ where: { id: planItemId } });
    return;
  }
  await deps.db.$transaction(async (tx) => {
    await tx.focusPlanItem.update({
      where: { id: planItemId },
      data: { recurrence: retired as unknown as Prisma.InputJsonValue },
    });
    await tx.focusCheckIn.deleteMany({
      where: { planItemId, date: { gte: plainToDbDate(today) } },
    });
  });
}

// Entries (the log)

/** Checks a logged value for the goal's shape. */
export function entryProblem(goal: FocusGoal, value: number): string | null {
  if (goal.shape === "SELF_RATED") {
    return Number.isInteger(value) && value >= RATING_MIN && value <= RATING_MAX
      ? null
      : `Rate it from ${RATING_MIN} to ${RATING_MAX}.`;
  }
  const unit = goal.unit as GoalUnit;
  if (value <= 0 && goal.shape !== "REACH") return "Log a number above zero.";
  if ((unit === "lb" || unit === "kg") && value <= 0) return "Log a weight above zero.";
  return null;
}

/** Whether a date is one a check-off or entry may be added for: from the start, up to a week back, never ahead. */
export function dateProblem(goal: FocusGoal, date: PlainDate, today: PlainDate): string | null {
  if (compareDates(date, today) > 0) return "That day hasn't happened yet.";
  if (compareDates(date, dbDateToPlain(goal.startDate)) < 0)
    return "That's before the goal started.";
  if (compareDates(date, addDays(today, -BACKFILL_DAYS)) < 0)
    return "You can log up to a week back.";
  return null;
}

export async function createEntry(
  deps: FocusDeps,
  userId: string,
  goalId: string,
  body: CreateEntryBody,
): Promise<GoalEntryDto> {
  const profile = await requireProfile(deps, userId);
  const goal = await requireGoal(deps.db, userId, goalId);
  const today = todayFor(profile, deps.now());
  const problem = dateProblem(goal, body.date, today) ?? entryProblem(goal, body.value);
  if (problem) throw badRequest("INVALID_ENTRY", problem);
  const entry = await deps.db.focusEntry.create({
    data: { goalId, date: plainToDbDate(body.date), value: body.value, note: body.note || null },
  });
  return toEntryDto(entry);
}

/** Deletes an entry. One logged by a check-off undoes the check-off too. */
export async function deleteEntry(deps: FocusDeps, userId: string, entryId: string): Promise<void> {
  const entry = await deps.db.focusEntry.findUnique({
    where: { id: entryId },
    include: { goal: true },
  });
  if (!entry || entry.goal.userId !== userId) throw notFound("ENTRY_NOT_FOUND", "Entry not found.");
  if (entry.checkInId) await deps.db.focusCheckIn.delete({ where: { id: entry.checkInId } });
  else await deps.db.focusEntry.delete({ where: { id: entryId } });
}
