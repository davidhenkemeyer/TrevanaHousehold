/**
 * The coach chat's screen logic (pure, unit-tested): what a proposed goal's
 * numbers say, whether the coach still owes an answer, and what an error
 * means for the person. The API decides everything; this only presents it.
 */
import type { CoachThread, ProposedGoalDto } from "@trevana/focus-contracts";
import { formatAmount } from "@trevana/focus-domain";
import { ApiError } from "@trevana/ui/client";
import { shortDate } from "./dates";

/** One line for a proposed goal's numbers: "200 lb → 185 lb by Mar 10". */
export function proposalTarget(goal: ProposedGoalDto): string {
  const amount = (v: number) => formatAmount(goal.unit, v);
  const by = goal.endDate ? ` by ${shortDate(goal.endDate)}` : "";
  const until = goal.endDate ? ` until ${shortDate(goal.endDate)}` : "";
  const target = goal.targetValue;
  switch (goal.shape) {
    case "REACH":
      return goal.startValue !== null && target !== null
        ? `${amount(goal.startValue)} → ${amount(target)}${by}`
        : `Target ${target === null ? "" : amount(target)}${by}`;
    case "TIMES_PER_WEEK":
      return `${target ?? 0} times a week${until}`;
    case "UNDER_LIMIT":
      return `Under ${target === null ? "" : amount(target)} a week${until}`;
    case "DAILY":
      return `Every day${until}`;
    case "COUNT_UP":
      return `${target === null ? "" : amount(target)}${by}`;
    case "MILESTONE":
      return `Reach ${target === null ? "" : amount(target)}${by}`;
    case "SELF_RATED":
      return `Rated weekly, 1 to 10${until}`;
  }
}

/** The chat's last message is the person's: the coach hasn't answered (it failed). */
export function awaitingCoach(thread: CoachThread): boolean {
  return thread.status === "OPEN" && thread.messages.at(-1)?.role === "PERSON";
}

/** The newest coach message with a proposal, if the chat is still open. */
export function currentProposal(thread: CoachThread) {
  if (thread.status !== "OPEN") return null;
  for (let i = thread.messages.length - 1; i >= 0; i--) {
    const m = thread.messages[i]!;
    if (m.role === "COACH" && m.proposal) return m;
  }
  return null;
}

const PLAN_ERRORS = new Set(["PLAN_REQUIRED", "COACH_ALLOWANCE", "GOAL_LIMIT"]);

/** Refused because of the plan (none, this month's coaching used, no room for a goal): offer the plan page. */
export function needsPlan(error: unknown): boolean {
  return error instanceof ApiError && PLAN_ERRORS.has(error.code);
}

/**
 * For a failed start: the chat the API saved anyway (the model was down),
 * so the app can open it and offer Retry.
 */
export function savedThreadId(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.code !== "COACH_UNAVAILABLE") return null;
  const details = error.details as { threadId?: unknown } | undefined;
  return typeof details?.threadId === "string" ? details.threadId : null;
}
