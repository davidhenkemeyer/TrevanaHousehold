/**
 * Words for the "Chores done" card: this week's and this month's numbers,
 * and the monthly target a parent can set. Encouraging, never "failed":
 * a missed chore costs nothing.
 */
import type { CompletionStats } from "@trevana/contracts";
import {
  COMPLETION_TARGET_MAX,
  COMPLETION_TARGET_MIN,
  COMPLETION_TARGET_STEP,
} from "@trevana/domain";

/** "6 of 7 done (86%)", or a note when nothing is finished yet. */
export function doneLine(stats: CompletionStats): string {
  const done = stats.onTime + stats.doneLate;
  const settled = done + stats.missed;
  if (stats.rate === null) return "Nothing finished yet";
  return `${done} of ${settled} done (${stats.rate}%)`;
}

/** "5 on time · 1 late · 1 missed", leaving out the zeros (but always on time). */
export function breakdownLine(stats: CompletionStats): string {
  const parts = [`${stats.onTime} on time`];
  if (stats.doneLate > 0) parts.push(`${stats.doneLate} late`);
  if (stats.missed > 0) parts.push(`${stats.missed} missed`);
  return parts.join(" · ");
}

/** The target line, or null without a target. */
export function targetLine(
  target: number | null,
  toTarget: number | null,
  month: CompletionStats | null,
): string | null {
  if (target === null) return null;
  if (month === null || month.rate === null) return `Target: ${target}% this month`;
  if (toTarget === 0) return `On target: ${target}% ✓`;
  if (toTarget === null) return `Target ${target}%: next month is a fresh start`;
  return `${toTarget} more done ${toTarget === 1 ? "reaches" : "reach"} ${target}%`;
}

/** The parent's choices: Off, then 50% to 100%. */
export const TARGET_OPTIONS: readonly { value: number; label: string }[] = [
  { value: 0, label: "Off" },
  ...Array.from(
    {
      length: (COMPLETION_TARGET_MAX - COMPLETION_TARGET_MIN) / (COMPLETION_TARGET_STEP * 2) + 1,
    },
    (_, i) => {
      const value = COMPLETION_TARGET_MIN + i * COMPLETION_TARGET_STEP * 2;
      return { value, label: `${value}%` };
    },
  ),
];
