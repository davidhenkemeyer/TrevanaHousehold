/**
 * The task state machine. Callers describe an action and who is acting; this
 * module decides whether it's allowed and what the task becomes. It never
 * mutates anything (the API applies the result in `transitionTask()`).
 *
 *   action    from                     to                        who
 *   start     OPEN                     IN_PROGRESS               a doer (see below)
 *   stop      IN_PROGRESS              OPEN                      a doer
 *   complete  OPEN, IN_PROGRESS        IN_REVIEW, or DONE        a doer
 *   approve   IN_REVIEW                DONE                      a reviewer
 *   sendBack  IN_REVIEW                IN_PROGRESS (with a note) a reviewer
 *   cancel    OPEN, IN_PROGRESS,       CANCELED                  a manager, or whoever created it
 *             IN_REVIEW
 *   reopen    DONE, CANCELED           OPEN                      a manager
 *
 * A doer is an assignee or a manager. An unassigned task is "up for grabs":
 * any member can start or complete it, and doing so assigns them.
 *
 * Review: when a task has a reviewer, completing it goes to IN_REVIEW, unless
 * the reviewer completes it themselves (no point reviewing your own work, as
 * in Family when a parent completes a chore). Without a reviewer it's DONE.
 * A reviewer is the task's reviewer or any manager.
 *
 * Late is a flag, not a status (as in Family): an overdue task can still be
 * finished, and the history keeps the due date honest.
 */
import type { WorkspaceRole } from "./roles.js";
import { canManage } from "./roles.js";

export const TASK_STATUSES = ["OPEN", "IN_PROGRESS", "IN_REVIEW", "DONE", "CANCELED"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  OPEN: "To do",
  IN_PROGRESS: "In progress",
  IN_REVIEW: "In review",
  DONE: "Done",
  CANCELED: "Canceled",
};

export const TASK_ACTIONS = [
  "start",
  "stop",
  "complete",
  "approve",
  "sendBack",
  "cancel",
  "reopen",
] as const;
export type TaskAction = (typeof TASK_ACTIONS)[number];

export function isClosedStatus(status: TaskStatus): boolean {
  return status === "DONE" || status === "CANCELED";
}

export interface TaskActor {
  role: WorkspaceRole;
  /** The actor is one of the task's assignees. */
  isAssignee: boolean;
  /** The actor is the task's named reviewer. */
  isReviewer: boolean;
  /** The actor created the task. */
  isCreator: boolean;
}

export interface TaskFacts {
  status: TaskStatus;
  hasAssignees: boolean;
  hasReviewer: boolean;
}

export type TaskTransition =
  | {
      ok: true;
      status: TaskStatus;
      /** The actor should be added as an assignee (they took an unassigned task). */
      assignActor: boolean;
    }
  | { ok: false; code: string; message: string };

const fail = (code: string, message: string): TaskTransition => ({ ok: false, code, message });

/** Whether the actor may do the work (start, stop, complete). */
function isDoer(task: TaskFacts, actor: TaskActor): boolean {
  return actor.isAssignee || canManage(actor.role) || !task.hasAssignees;
}

function isReviewerOf(actor: TaskActor): boolean {
  return actor.isReviewer || canManage(actor.role);
}

export function applyTaskAction(
  task: TaskFacts,
  action: TaskAction,
  actor: TaskActor,
): TaskTransition {
  const s = task.status;
  const takes = !task.hasAssignees && !actor.isAssignee;
  switch (action) {
    case "start":
      if (s !== "OPEN")
        return fail("INVALID_TRANSITION", "Only a task that's to do can be started.");
      if (!isDoer(task, actor)) return notYours();
      return { ok: true, status: "IN_PROGRESS", assignActor: takes };
    case "stop":
      if (s !== "IN_PROGRESS") return fail("INVALID_TRANSITION", "That task isn't in progress.");
      if (!isDoer(task, actor)) return notYours();
      return { ok: true, status: "OPEN", assignActor: false };
    case "complete": {
      if (s !== "OPEN" && s !== "IN_PROGRESS") {
        return fail(
          "INVALID_TRANSITION",
          "Only a task that's to do or in progress can be completed.",
        );
      }
      if (!isDoer(task, actor)) return notYours();
      const needsReview = task.hasReviewer && !actor.isReviewer;
      return { ok: true, status: needsReview ? "IN_REVIEW" : "DONE", assignActor: takes };
    }
    case "approve":
    case "sendBack":
      if (s !== "IN_REVIEW")
        return fail("INVALID_TRANSITION", "That task isn't waiting for review.");
      if (!isReviewerOf(actor)) {
        return fail("REVIEWER_REQUIRED", "Only the reviewer or a manager can review this task.");
      }
      return {
        ok: true,
        status: action === "approve" ? "DONE" : "IN_PROGRESS",
        assignActor: false,
      };
    case "cancel":
      if (isClosedStatus(s)) return fail("INVALID_TRANSITION", "That task is already closed.");
      if (!canManage(actor.role) && !actor.isCreator) {
        return fail(
          "MANAGER_REQUIRED",
          "Only a manager or whoever created it can cancel this task.",
        );
      }
      return { ok: true, status: "CANCELED", assignActor: false };
    case "reopen":
      if (!isClosedStatus(s))
        return fail("INVALID_TRANSITION", "Only a closed task can be reopened.");
      if (!canManage(actor.role))
        return fail("MANAGER_REQUIRED", "Only a manager can reopen a task.");
      return { ok: true, status: "OPEN", assignActor: false };
  }
}

function notYours(): TaskTransition {
  return fail("NOT_ASSIGNED", "This task is assigned to someone else.");
}

/** The actions the actor can take now, for the app's buttons (the API still checks). */
export function availableTaskActions(task: TaskFacts, actor: TaskActor): TaskAction[] {
  return TASK_ACTIONS.filter((action) => applyTaskAction(task, action, actor).ok);
}

/** Overdue: past its due time and not finished or waiting for review. */
export function isOverdue(task: { status: TaskStatus; dueAt: Date | null }, now: Date): boolean {
  if (task.dueAt === null) return false;
  if (task.status === "IN_REVIEW" || isClosedStatus(task.status)) return false;
  return task.dueAt.getTime() < now.getTime();
}

/** Sending work back needs a note, so the person knows what to change. */
export const SEND_BACK_NOTE_REQUIRED = true;
export const MAX_TITLE_LENGTH = 200;
export const MAX_DESCRIPTION_LENGTH = 10_000;
export const MAX_COMMENT_LENGTH = 5_000;
export const MAX_CHECKLIST_ITEMS = 50;
