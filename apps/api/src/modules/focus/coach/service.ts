/**
 * Trevana Focus's AI coach: the goal-setup chat (docs/trevana-focus.md, "The
 * AI coach"; stage 2).
 *
 * A turn: save the person's message, ask the model (instructions and their
 * profile first, both cached), log the call's usage, and check the answer:
 * its JSON against coachTurnSchema, any proposal against checkProposals. A
 * failed check gets one retry with the problems spelled out; a second failure
 * keeps the reply's text (or a fallback) without the proposal. Nothing the
 * model says becomes a goal until the person starts it, and starting it goes
 * through createGoal, so every goal rule runs again.
 *
 * Never logged or reported anywhere: message text and facts. Usage rows carry
 * only token counts and cost.
 */
import type {
  CoachThread,
  CoachTurn,
  GoalDto,
  ProfileFacts,
  StartCoachThreadBody,
  StartProposedGoalBody,
} from "@trevana/focus-contracts";
import { coachTurnSchema } from "@trevana/focus-contracts";
import {
  type PlainDate,
  addDays,
  compareDates,
  daysBetween,
  isPlainDate,
  zonedDateTimeToInstant,
} from "@trevana/domain";
import {
  COACH_MESSAGES_PER_DAY,
  MAX_THREAD_MESSAGES,
  type ProfileFact,
  type ProposedGoal,
  checkProposals,
  coachAllowanceMonth,
  costMicros,
  factsToAdd,
  findTemplate,
} from "@trevana/focus-domain";
import type { Deps } from "../../../deps.js";
import { AppError, conflict, notFound } from "../../../errors.js";
import type { FocusCoachThread, FocusProfile, Prisma } from "../../../generated/prisma/client.js";
import { AiUnavailableError, type AiMessage, type AiResult } from "../../../lib/ai/types.js";
import { reportError } from "../../../lib/errorTracking.js";
import { createGoal } from "../goals.js";
import { countActiveGoals, planForProfile, requireRoomForGoal } from "../plans.js";
import { requireProfile, todayFor } from "../profile.js";
import { storedProposal, toCoachMessageDto, toFactDto } from "../views.js";
import { COACH_INSTRUCTIONS, coachContext, retryMessage } from "./prompt.js";

type CoachDeps = Pick<Deps, "db" | "now" | "ai">;

export const SETUP_PURPOSE = "focus-setup";
const DAY_MS = 24 * 3_600_000;

/** Shown when the model's answer couldn't be used twice in a row. */
export const FALLBACK_REPLY =
  "Let me rethink that. Is there anything about your schedule, equipment, or limits I should know before I suggest a plan?";
/** Shown when the model declines to help. */
export const REFUSAL_REPLY =
  "I can't help with that one. I can help you plan a goal: fitness, food, money, reading, or a habit you want to build.";

// ---------------------------------------------------------------------------
// Access and limits

function requireCoach(deps: CoachDeps): void {
  if (!deps.ai.available) {
    throw new AppError(503, "COACH_UNAVAILABLE", "The coach isn't available on this server.");
  }
}

async function requireThread(
  deps: CoachDeps,
  userId: string,
  threadId: string,
): Promise<FocusCoachThread> {
  const thread = await deps.db.focusCoachThread.findUnique({ where: { id: threadId } });
  if (!thread || thread.userId !== userId) {
    throw notFound("THREAD_NOT_FOUND", "That conversation doesn't exist.");
  }
  return thread;
}

/** Messages the person sent the coach in the last 24 hours (fair use). */
async function messagesInLastDay(deps: CoachDeps, userId: string): Promise<number> {
  return deps.db.focusCoachMessage.count({
    where: {
      role: "PERSON",
      createdAt: { gt: new Date(deps.now().getTime() - DAY_MS) },
      thread: { userId },
    },
  });
}

async function requireMessagesLeft(deps: CoachDeps, userId: string): Promise<void> {
  if ((await messagesInLastDay(deps, userId)) >= COACH_MESSAGES_PER_DAY) {
    throw new AppError(
      429,
      "COACH_LIMIT",
      "You've reached today's limit of messages to the coach. Try again tomorrow.",
    );
  }
}

/** What the coach has cost the person since the 1st of this month, in their time zone. */
export async function coachSpentThisMonth(
  deps: Pick<Deps, "db" | "now">,
  profile: FocusProfile,
): Promise<{ micros: number; resetsOn: PlainDate }> {
  const month = coachAllowanceMonth(todayFor(profile, deps.now()));
  const since = zonedDateTimeToInstant(month.start, "00:00", profile.timeZone);
  const spent = await deps.db.focusAiUsage.aggregate({
    where: { userId: profile.userId, createdAt: { gte: since } },
    _sum: { costMicros: true },
  });
  return { micros: spent._sum.costMicros ?? 0, resetsOn: month.next };
}

/**
 * The plan's monthly allowance for the coach (focus-domain plans.ts). It's
 * checked before a turn, so the last turn can go a little over; that's the
 * price of never cutting the coach off mid-answer.
 */
async function requireCoachAllowance(deps: CoachDeps, profile: FocusProfile): Promise<void> {
  const plan = await planForProfile(deps.db, profile, deps.now());
  if (plan.tier === null) {
    throw new AppError(
      403,
      "PLAN_REQUIRED",
      "Your free trial has ended. Choose a plan to keep working with your coach.",
    );
  }
  const spent = await coachSpentThisMonth(deps, profile);
  if (spent.micros < plan.coachAllowanceMicros) return;
  const resumes = new Date(`${spent.resetsOn}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
  throw new AppError(
    429,
    "COACH_ALLOWANCE",
    `You've used this month's coaching on your plan. Your coach is back on ${resumes}; your goals and check-ins keep working until then.`,
    { resetsOn: spent.resetsOn },
  );
}

// ---------------------------------------------------------------------------
// Threads

export async function getThread(
  deps: CoachDeps,
  userId: string,
  threadId: string,
): Promise<CoachThread> {
  await requireProfile(deps, userId);
  const thread = await requireThread(deps, userId, threadId);
  return threadDto(deps, thread);
}

async function threadDto(deps: CoachDeps, thread: FocusCoachThread): Promise<CoachThread> {
  const messages = await deps.db.focusCoachMessage.findMany({
    where: { threadId: thread.id },
    orderBy: { createdAt: "asc" },
  });
  const used = await messagesInLastDay(deps, thread.userId);
  return {
    id: thread.id,
    status: thread.status,
    goalId: thread.goalId,
    messages: messages.map(toCoachMessageDto),
    messagesLeftToday: Math.max(0, COACH_MESSAGES_PER_DAY - used),
  };
}

/**
 * Starts a setup chat with the person's first message and returns it with
 * the coach's reply. When the model can't be reached, the chat is still
 * saved: the error's details carry its id, so the app can open it and retry.
 */
export async function startThread(
  deps: CoachDeps,
  userId: string,
  body: StartCoachThreadBody,
): Promise<CoachThread> {
  requireCoach(deps);
  const profile = await requireProfile(deps, userId);
  const template = body.templateId ? findTemplate(body.templateId) : undefined;
  if (body.templateId && !template) {
    throw new AppError(400, "UNKNOWN_TEMPLATE", "That example goal doesn't exist.");
  }
  // No point planning a goal there's no room to start.
  await requireRoomForGoal(deps.db, profile, deps.now());
  await requireMessagesLeft(deps, userId);
  await requireCoachAllowance(deps, profile);

  const now = deps.now();
  const thread = await deps.db.focusCoachThread.create({
    data: { userId, templateId: template?.id ?? null, createdAt: now, updatedAt: now },
  });
  await deps.db.focusCoachMessage.create({
    data: { threadId: thread.id, role: "PERSON", text: body.message, createdAt: now },
  });
  await runTurn(deps, profile, thread);
  return threadDto(deps, await requireThread(deps, userId, thread.id));
}

/** The person's next message, and the coach's answer. */
export async function sendMessage(
  deps: CoachDeps,
  userId: string,
  threadId: string,
  message: string,
): Promise<CoachThread> {
  requireCoach(deps);
  const profile = await requireProfile(deps, userId);
  const thread = await requireOpenThread(deps, userId, threadId);
  await requireMessagesLeft(deps, userId);
  await requireCoachAllowance(deps, profile);
  const count = await deps.db.focusCoachMessage.count({ where: { threadId } });
  if (count >= MAX_THREAD_MESSAGES) {
    throw conflict(
      "THREAD_FULL",
      "This conversation is getting long. Start a new one; the coach remembers what you've told it.",
    );
  }
  await deps.db.focusCoachMessage.create({
    data: { threadId, role: "PERSON", text: message, createdAt: deps.now() },
  });
  await runTurn(deps, profile, thread);
  return threadDto(deps, await requireThread(deps, userId, threadId));
}

/** Asks the coach again after a failed turn (the last message is still the person's). */
export async function retryTurn(
  deps: CoachDeps,
  userId: string,
  threadId: string,
): Promise<CoachThread> {
  requireCoach(deps);
  const profile = await requireProfile(deps, userId);
  const thread = await requireOpenThread(deps, userId, threadId);
  const last = await deps.db.focusCoachMessage.findFirst({
    where: { threadId },
    orderBy: { createdAt: "desc" },
  });
  if (last?.role !== "PERSON") {
    throw conflict("NOTHING_TO_RETRY", "The coach has already answered.");
  }
  await requireCoachAllowance(deps, profile);
  await runTurn(deps, profile, thread);
  return threadDto(deps, await requireThread(deps, userId, threadId));
}

async function requireOpenThread(deps: CoachDeps, userId: string, threadId: string) {
  const thread = await requireThread(deps, userId, threadId);
  if (thread.status !== "OPEN") {
    throw conflict("THREAD_CLOSED", "This conversation has finished. Start a new one.");
  }
  return thread;
}

// ---------------------------------------------------------------------------
// One turn

interface CheckedTurn {
  reply: string;
  facts: ProfileFact[];
  proposal: ProposedGoal[] | null;
}

async function runTurn(
  deps: CoachDeps,
  profile: FocusProfile,
  thread: FocusCoachThread,
): Promise<void> {
  const userId = profile.userId;
  const today = todayFor(profile, deps.now());
  const [history, facts, activeGoals] = [
    await deps.db.focusCoachMessage.findMany({
      where: { threadId: thread.id },
      orderBy: { createdAt: "asc" },
    }),
    await deps.db.focusProfileFact.findMany({
      where: { userId },
      orderBy: { createdAt: "asc" },
    }),
    await deps.db.focusGoal.findMany({
      where: { userId, status: "ACTIVE" },
      select: { title: true },
    }),
  ];
  const plan = await planForProfile(deps.db, profile, deps.now());
  const active = await countActiveGoals(deps.db, userId);
  const context = coachContext({
    today,
    timeZone: profile.timeZone,
    facts,
    activeGoals: activeGoals.map((g) => g.title),
    goalsLeft: Math.max(0, plan.maxActiveGoals - active),
    template: thread.templateId ? (findTemplate(thread.templateId) ?? null) : null,
  });
  const messages: AiMessage[] = history.map((m) => ({
    role: m.role === "PERSON" ? "user" : "assistant",
    text: m.role === "PERSON" ? m.text : coachHistoryText(m.text, storedProposal(m)),
  }));

  const ask = async (msgs: AiMessage[]): Promise<AiResult> => {
    let result: AiResult;
    try {
      result = await deps.ai.complete({
        purpose: SETUP_PURPOSE,
        system: COACH_INSTRUCTIONS,
        context,
        messages: msgs,
        schema: coachTurnSchema,
        effort: "medium",
      });
    } catch (error) {
      if (!(error instanceof AiUnavailableError)) reportError(error, { job: SETUP_PURPOSE });
      throw new AppError(
        503,
        "COACH_UNAVAILABLE",
        "The coach can't answer right now. Try again in a moment.",
        { threadId: thread.id },
      );
    }
    await deps.db.focusAiUsage.create({
      data: {
        userId,
        purpose: SETUP_PURPOSE,
        model: result.model,
        ...result.usage,
        costMicros: costMicros(result.model, result.usage),
        createdAt: deps.now(),
      },
    });
    return result;
  };

  let result = await ask(messages);
  const firstOutput = result.output;
  let checked: CheckedTurn | { problems: string[] } | "refused" = check(result, facts, today);
  if (typeof checked === "object" && "problems" in checked) {
    result = await ask([
      ...messages,
      { role: "assistant", text: result.text || "(no answer)" },
      { role: "user", text: retryMessage(checked.problems) },
    ]);
    const second = check(result, facts, today);
    if (second === "refused" || !("problems" in second)) checked = second;
    else {
      // Keep what can be kept: the reply and facts, without the proposal.
      const parsed = coachTurnSchema.safeParse(result.output);
      checked = parsed.success
        ? { reply: FALLBACK_REPLY, facts: parsed.data.newFacts, proposal: null }
        : { reply: FALLBACK_REPLY, facts: [], proposal: null };
    }
  }
  const turn: CheckedTurn =
    checked === "refused" ? { reply: REFUSAL_REPLY, facts: [], proposal: null } : checked;
  // Facts are what the person said, whatever was wrong with the proposal: keep
  // those from a rejected first answer too (a history of disordered eating
  // must never be lost).
  const firstTry = coachTurnSchema.safeParse(firstOutput);
  if (firstTry.success) turn.facts = [...firstTry.data.newFacts, ...turn.facts];

  await deps.db.$transaction(async (tx) => {
    const existing = await tx.focusProfileFact.findMany({
      where: { userId },
      select: { text: true },
    });
    const now = deps.now();
    for (const fact of factsToAdd(existing, turn.facts)) {
      await tx.focusProfileFact.create({ data: { userId, ...fact, createdAt: now } });
    }
    await tx.focusCoachMessage.create({
      data: {
        threadId: thread.id,
        role: "COACH",
        text: turn.reply,
        ...(turn.proposal && { proposal: turn.proposal as unknown as Prisma.InputJsonValue }),
        createdAt: now,
      },
    });
    await tx.focusCoachThread.update({ where: { id: thread.id }, data: { updatedAt: now } });
  });
}

/** Checks a model answer: its shape, then any proposal against the rules. */
function check(
  result: AiResult,
  facts: readonly Pick<ProfileFact, "noWeightTargets">[],
  today: PlainDate,
): CheckedTurn | { problems: string[] } | "refused" {
  if (result.stopReason === "refusal") return "refused";
  const parsed = coachTurnSchema.safeParse(result.output);
  if (!parsed.success) {
    return { problems: ["The answer wasn't in the required JSON format."] };
  }
  const turn = parsed.data;
  const reply = turn.reply.trim();
  if (!reply) return { problems: ["reply: say something to the person."] };
  if (!turn.proposal) return { reply, facts: turn.newFacts, proposal: null };

  const goals = turn.proposal.goals.map(toProposedGoal);
  // The facts learned in this very turn count too (a history of disordered eating).
  const problems = checkProposals(goals, [...facts, ...turn.newFacts], today);
  if (problems.length) return { problems };
  return { reply, facts: turn.newFacts, proposal: goals };
}

function toProposedGoal(goal: NonNullable<CoachTurn["proposal"]>["goals"][number]): ProposedGoal {
  return {
    title: goal.title.trim(),
    shape: goal.shape,
    unit: goal.unit,
    startValue: goal.startValue,
    targetValue: goal.targetValue,
    startDate: goal.startDate as PlainDate,
    endDate: goal.endDate as PlainDate | null,
    steps: goal.steps.map((s) => ({
      title: s.title.trim(),
      freq: s.freq,
      ...(s.freq === "WEEKLY" && { byWeekday: s.byWeekday ?? [] }),
      isKey: s.isKey,
      countsToward: s.countsToward,
    })),
    recommendation: {
      approach: goal.recommendation.approach.trim(),
      why: goal.recommendation.why.trim(),
      keyActions: goal.recommendation.keyActions.map((a) => a.trim()).filter(Boolean),
    },
  };
}

/** How an earlier coach message reads back to the model: its reply, plus what it proposed. */
function coachHistoryText(text: string, proposal: ProposedGoal[] | null): string {
  if (!proposal) return text;
  return `${text}\n\n(Proposed, shown to the person as cards: ${JSON.stringify(proposal)})`;
}

// ---------------------------------------------------------------------------
// Starting a proposed goal

/**
 * Starts one of a coach message's proposed goals. The thread is claimed
 * first (so a double tap can't start two goals), and the goal goes through
 * createGoal, so the plan limit and every goal rule apply again. A proposal
 * from an earlier day starts today instead, keeping its length.
 */
export async function startProposedGoal(
  deps: CoachDeps,
  userId: string,
  threadId: string,
  body: StartProposedGoalBody,
): Promise<GoalDto> {
  const profile = await requireProfile(deps, userId);
  const thread = await requireThread(deps, userId, threadId);
  if (thread.goalId)
    throw conflict("ALREADY_STARTED", "A goal was already started from this chat.");
  const message = await deps.db.focusCoachMessage.findUnique({ where: { id: body.messageId } });
  const proposal = message && message.threadId === threadId ? storedProposal(message) : null;
  const goal = proposal?.[body.option ?? 0];
  if (!goal) throw notFound("PROPOSAL_NOT_FOUND", "That suggestion doesn't exist.");

  const claimed = await deps.db.focusCoachThread.updateMany({
    where: { id: threadId, status: "OPEN", goalId: null },
    data: { status: "DONE", updatedAt: deps.now() },
  });
  if (claimed.count === 0) {
    throw conflict("ALREADY_STARTED", "A goal was already started from this chat.");
  }

  const today = todayFor(profile, deps.now());
  const { startDate, endDate } = startingFrom(goal, today);
  let created: GoalDto;
  try {
    created = await createGoal(deps, userId, {
      ...(thread.templateId && { templateId: thread.templateId }),
      title: goal.title,
      shape: goal.shape,
      unit: goal.unit,
      startValue: goal.startValue,
      targetValue: goal.targetValue,
      startDate,
      endDate,
      planItems: goal.steps.map((step) => ({
        title: step.title,
        recurrence:
          step.freq === "WEEKLY"
            ? { freq: "WEEKLY" as const, startDate, byWeekday: step.byWeekday ?? [] }
            : { freq: "DAILY" as const, startDate },
        isKey: step.isKey,
        countsToward: step.countsToward,
      })),
    });
  } catch (error) {
    // Nothing was started: the chat stays open.
    await deps.db.focusCoachThread.update({
      where: { id: threadId },
      data: { status: "OPEN" },
    });
    throw error;
  }
  await deps.db.focusGoal.update({
    where: { id: created.id },
    data: { recommendation: goal.recommendation as unknown as Prisma.InputJsonValue },
  });
  await deps.db.focusCoachThread.update({ where: { id: threadId }, data: { goalId: created.id } });
  return created;
}

/** A proposal's dates, moved to start today if its start has passed. */
export function startingFrom(
  goal: Pick<ProposedGoal, "startDate" | "endDate">,
  today: PlainDate,
): { startDate: PlainDate; endDate: PlainDate | null } {
  if (!isPlainDate(goal.startDate) || compareDates(goal.startDate, today) >= 0) {
    return { startDate: goal.startDate, endDate: goal.endDate };
  }
  const shift = daysBetween(goal.startDate, today);
  return { startDate: today, endDate: goal.endDate ? addDays(goal.endDate, shift) : null };
}

// ---------------------------------------------------------------------------
// What the coach knows

export async function listFacts(deps: CoachDeps, userId: string): Promise<ProfileFacts> {
  await requireProfile(deps, userId);
  const facts = await deps.db.focusProfileFact.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
  });
  return { facts: facts.map(toFactDto) };
}

export async function deleteFact(deps: CoachDeps, userId: string, factId: string): Promise<void> {
  const deleted = await deps.db.focusProfileFact.deleteMany({ where: { id: factId, userId } });
  if (deleted.count === 0) throw notFound("FACT_NOT_FOUND", "That fact doesn't exist.");
}
