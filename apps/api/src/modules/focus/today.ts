/**
 * Today in Trevana Focus: every active goal's steps due on a day, with
 * check-offs. Checking off a step that counts toward its goal also logs 1
 * (a workout, a day) in the same transaction; undoing it removes that entry.
 *
 * One-time steps ("Book the exam") show every day from their start until
 * they're checked off, and can be checked off once.
 */
import type { CheckInBody, FocusToday } from "@trevana/focus-contracts";
import {
  type PlainDate,
  type RecurrenceRule,
  compareDates,
  formatShortDate,
  occursOn,
} from "@trevana/domain";
import {
  EMPTY_STREAK,
  isOneOff,
  itemsDueOn,
  oneOffState,
  progressFor,
} from "@trevana/focus-domain";
import type { Deps } from "../../deps.js";
import { badRequest, conflict, notFound } from "../../errors.js";
import { dbDateToPlain, plainToDbDate } from "../../lib/dates.js";
import { isUniqueViolation } from "../../errors.js";
import { dateProblem, isLive, loadGoalStateFor, streaksOf } from "./goals.js";
import { goalsPausedByPlan } from "./plans.js";
import { requireProfile, todayFor } from "./profile.js";
import { logLabelFor, toGoalSpec, toPlanItemSpec } from "./views.js";

type FocusDeps = Pick<Deps, "db" | "now">;

export async function getToday(
  deps: FocusDeps,
  userId: string,
  date?: PlainDate,
): Promise<FocusToday> {
  const profile = await requireProfile(deps, userId);
  const today = todayFor(profile, deps.now());
  if (date && compareDates(date, today) > 0)
    throw badRequest("FUTURE_DATE", "That day hasn't happened yet.");
  const day = date ?? today;
  const state = await loadGoalStateFor(deps, profile, today);
  const { overall, byGoal } = streaksOf(state, today);
  const done = new Set(state.checkIns.map((c) => `${c.planItemId}|${c.date}`));

  // Goals over the plan's limit are paused by it: not on Today.
  const goals = state.goals
    .filter((g) => isLive(state, g))
    .filter((g) => compareDates(day, dbDateToPlain(g.startDate)) >= 0)
    .map((g) => {
      const progress = progressFor(
        toGoalSpec(g),
        (state.entries.get(g.id) ?? []).map((e) => ({
          date: dbDateToPlain(e.date),
          value: e.value,
        })),
        today,
      );
      const items = itemsDueOn(g.planItems.map(toPlanItemSpec), day, state.oneOffDoneOn).map(
        (i) => {
          const oneOff = isOneOff(i);
          const deadline = oneOff ? oneOffState(i, day) : { dueDate: null, overdue: false };
          const isDone = oneOff ? state.oneOffDoneOn.get(i.id) === day : done.has(`${i.id}|${day}`);
          return {
            planItemId: i.id,
            title: i.title,
            isKey: i.isKey,
            done: isDone,
            oneOff,
            dueDate: deadline.dueDate,
            overdue: deadline.overdue && !isDone,
          };
        },
      );
      return {
        goalId: g.id,
        title: g.title,
        shape: g.shape,
        unit: toGoalSpec(g).unit,
        logLabel: logLabelFor(g),
        pace: progress.pace,
        paceText: progress.paceText,
        summary: progress.summary,
        percent: progress.percent,
        streak: byGoal.get(g.id) ?? EMPTY_STREAK,
        items,
      };
    });
  return { date: day, streak: overall, goals };
}

/** The step and its goal, if they're the caller's and the step is due that day. */
async function requireDueItem(deps: FocusDeps, userId: string, body: CheckInBody) {
  const profile = await requireProfile(deps, userId);
  const item = await deps.db.focusPlanItem.findUnique({
    where: { id: body.planItemId },
    include: { goal: true },
  });
  if (!item || item.goal.userId !== userId)
    throw notFound("PLAN_ITEM_NOT_FOUND", "Step not found.");
  const today = todayFor(profile, deps.now());
  const problem = dateProblem(item.goal, body.date, today);
  if (problem) throw badRequest("INVALID_DATE", problem);
  return { item, profile };
}

/** Checks a step off for a day. Doing it twice changes nothing. */
export async function checkIn(
  deps: FocusDeps,
  userId: string,
  body: CheckInBody,
): Promise<{ done: true }> {
  const { item, profile } = await requireDueItem(deps, userId, body);
  if (item.goal.status !== "ACTIVE")
    throw conflict("GOAL_NOT_ACTIVE", "This goal is paused or finished.");
  if ((await goalsPausedByPlan(deps.db, profile, deps.now())).has(item.goalId)) {
    throw conflict(
      "GOAL_PAUSED_BY_PLAN",
      "This goal is paused: your plan covers fewer goals. Choose a bigger plan, or pause another goal to make room.",
    );
  }
  const rule = item.recurrence as unknown as RecurrenceRule;
  const date = plainToDbDate(body.date);
  if (rule.freq === "ONCE") {
    // A one-time step: any day from its start, once.
    if (compareDates(body.date, rule.startDate as PlainDate) < 0) {
      throw badRequest("NOT_DUE", "This step starts later.");
    }
    const earlier = await deps.db.focusCheckIn.findFirst({
      where: { planItemId: item.id, date: { not: date } },
      select: { date: true },
    });
    if (earlier) {
      throw conflict(
        "ALREADY_DONE",
        `This step is already done (${formatShortDate(dbDateToPlain(earlier.date))}).`,
      );
    }
  } else if (!occursOn(rule, body.date)) {
    throw badRequest("NOT_DUE", "This step isn't planned for that day.");
  }
  const existing = await deps.db.focusCheckIn.findUnique({
    where: { planItemId_date: { planItemId: item.id, date } },
  });
  if (existing) return { done: true };
  try {
    await deps.db.$transaction(async (tx) => {
      const checkIn = await tx.focusCheckIn.create({ data: { planItemId: item.id, date } });
      if (item.countsToward) {
        await tx.focusEntry.create({
          data: { goalId: item.goalId, date, value: 1, checkInId: checkIn.id },
        });
      }
    });
  } catch (error) {
    // Two taps at once: the other one already checked it off.
    if (!isUniqueViolation(error)) throw error;
  }
  return { done: true };
}

/** Undoes a check-off (and the entry it logged). Undoing twice changes nothing. */
export async function uncheck(
  deps: FocusDeps,
  userId: string,
  body: CheckInBody,
): Promise<{ done: false }> {
  const { item } = await requireDueItem(deps, userId, body);
  // Always allowed, even on a paused goal: undoing never needs a plan.
  // The entry it logged goes with it (onDelete: Cascade).
  await deps.db.focusCheckIn.deleteMany({
    where: { planItemId: item.id, date: plainToDbDate(body.date) },
  });
  return { done: false };
}
