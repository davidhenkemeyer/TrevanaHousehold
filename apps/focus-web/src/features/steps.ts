/**
 * Plan steps as the Focus app shows and adds them, including one-time steps
 * ("Book the exam"), which stay on Today until they're checked off. The rules
 * (never key, never counted, due by the goal's end) are the API's.
 */
import type { PlanItemDto, TodayItem } from "@trevana/focus-contracts";
import { addDays, shortDate } from "./dates";

/** A Today row's label: the key step's ★, or a one-time step's due date. */
export function todayStepLabel(item: TodayItem): string {
  if (item.isKey) return `${item.title} ★`;
  if (!item.oneOff || !item.dueDate || item.done) return item.title;
  return item.overdue
    ? `${item.title} · was due ${shortDate(item.dueDate)}`
    : `${item.title} · by ${shortDate(item.dueDate)}`;
}

/** A plan step's caption on the goal screen. */
export function stepCaption(item: PlanItemDto): string {
  const parts = [item.when];
  if (item.doneOn) parts.push(`done ${shortDate(item.doneOn)}`);
  if (item.countsToward) parts.push("counts toward the goal");
  return parts.join(" · ");
}

export interface DueChoice {
  label: string;
  /** "YYYY-MM-DD", or null for no due date. */
  date: string | null;
}

/** The "By" choices for a new one-time step: none, a few weeks out, or the goal's end. */
export function dueChoices(today: string, goalEnd: string | null): DueChoice[] {
  const choices: DueChoice[] = [{ label: "No date", date: null }];
  for (const [label, days] of [
    ["1 week", 7],
    ["2 weeks", 14],
    ["4 weeks", 28],
    ["8 weeks", 56],
  ] as const) {
    const date = addDays(today, days);
    if (!goalEnd || date <= goalEnd) choices.push({ label, date });
  }
  if (goalEnd && goalEnd >= today) choices.push({ label: "By the goal's end", date: goalEnd });
  return choices;
}
