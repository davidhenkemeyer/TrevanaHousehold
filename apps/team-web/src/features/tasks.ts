/**
 * Pure helpers for showing tasks: board columns, due-date wording, action
 * labels, and people's names. The API decides what's allowed; this only words
 * and arranges it. Unit-tested (tasks.test.ts).
 */
import type { Task, WorkspaceDetail } from "@trevana/team-contracts";
import type { TaskAction } from "@trevana/team-domain";
import { formatMinutes, TASK_STATUS_LABELS } from "@trevana/team-domain";

export const BOARD_COLUMNS = ["OPEN", "IN_PROGRESS", "IN_REVIEW", "DONE"] as const;
export type BoardColumn = (typeof BOARD_COLUMNS)[number];

export const COLUMN_LABELS: Record<BoardColumn, string> = {
  OPEN: TASK_STATUS_LABELS.OPEN,
  IN_PROGRESS: TASK_STATUS_LABELS.IN_PROGRESS,
  IN_REVIEW: TASK_STATUS_LABELS.IN_REVIEW,
  DONE: TASK_STATUS_LABELS.DONE,
};

/** Tasks by board column (canceled ones aren't on the board), keeping the API's order. */
/** The narrowest a board column gets before the board wraps to fewer columns. */
export const MIN_BOARD_COLUMN = 260;

/**
 * How many board columns sit side by side in `width` pixels of content:
 * all four on a desktop, two by two on a tablet or a narrow window, and one
 * stacked list on a phone. Never three (that would leave Done alone below).
 */
export function boardColumnsPerRow(width: number, gap: number): 1 | 2 | 4 {
  const fits = (n: number) => n * MIN_BOARD_COLUMN + (n - 1) * gap <= width;
  if (fits(4)) return 4;
  if (fits(2)) return 2;
  return 1;
}

export function byColumn(tasks: readonly Task[]): Record<BoardColumn, Task[]> {
  const columns: Record<BoardColumn, Task[]> = {
    OPEN: [],
    IN_PROGRESS: [],
    IN_REVIEW: [],
    DONE: [],
  };
  for (const task of tasks) {
    if (task.status !== "CANCELED") columns[task.status].push(task);
  }
  return columns;
}

/** Button labels for the actions the API offers. */
export const ACTION_LABELS: Record<TaskAction, string> = {
  start: "Start",
  stop: "Move back to To do",
  complete: "Mark done",
  approve: "Approve",
  sendBack: "Send back",
  cancel: "Cancel task",
  reopen: "Reopen",
};

/** The primary action first: what someone most likely wants to do next. */
const ACTION_ORDER: readonly TaskAction[] = [
  "approve",
  "complete",
  "start",
  "sendBack",
  "reopen",
  "stop",
  "cancel",
];
export function orderedActions(actions: readonly TaskAction[]): TaskAction[] {
  return ACTION_ORDER.filter((a) => actions.includes(a));
}

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

const time = (d: Date) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const date = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** "Overdue · Dec 2", "Due today, 3:00 PM", "Due tomorrow", "Due Dec 9", or null without a due date. */
export function dueLabel(task: Pick<Task, "dueAt" | "overdue">, now: Date): string | null {
  if (!task.dueAt) return null;
  const due = new Date(task.dueAt);
  if (task.overdue) return `Overdue · ${date(due)}`;
  if (sameDay(due, now)) return `Due today, ${time(due)}`;
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (sameDay(due, tomorrow)) return "Due tomorrow";
  return `Due ${date(due)}`;
}

/** "1h 30m of 4h", "45m logged", or null when time tracking is off or nothing is known. */
export function timeLabel(task: Pick<Task, "loggedMinutes" | "estimateMinutes">): string | null {
  if (task.loggedMinutes === null)
    return task.estimateMinutes ? `Estimate ${formatMinutes(task.estimateMinutes)}` : null;
  if (task.estimateMinutes)
    return `${formatMinutes(task.loggedMinutes)} of ${formatMinutes(task.estimateMinutes)}`;
  return task.loggedMinutes > 0 ? `${formatMinutes(task.loggedMinutes)} logged` : null;
}

/** A member's name by id (or "Someone" for a removed member). */
export function nameOf(detail: WorkspaceDetail | undefined, memberId: string | null): string {
  if (!memberId) return "Nobody";
  return detail?.members.find((m) => m.id === memberId)?.displayName ?? "Someone";
}

/**
 * A due date from the form's fields (local time): "2026-12-05" and "17:00".
 * No date means no due date; no time means the end of that working day (5 PM).
 */
export function dueFromInput(day: string, at: string): string | null | "invalid" {
  if (day.trim() === "") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day.trim());
  const t = at.trim() === "" ? ["", "17", "00"] : /^(\d{1,2}):(\d{2})$/.exec(at.trim());
  if (!m || !t) return "invalid";
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(t[1]), Number(t[2]));
  if (Number.isNaN(d.getTime()) || d.getDate() !== Number(m[3])) return "invalid";
  return d.toISOString();
}

/** The form's fields for an existing due date (local time). */
export function inputFromDue(dueAt: string | null): { day: string; at: string } {
  if (!dueAt) return { day: "", at: "" };
  const d = new Date(dueAt);
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    day: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    at: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}
