/**
 * Pure helpers for the Sprints screens: wording, the capacity bar, and the
 * burndown chart's geometry. The API decides everything; this only words and
 * draws it. Unit-tested (sprints.test.ts). Burndown and velocity are always
 * the team's, never per person.
 */
import type { BurndownPoint, Sprint, SprintList } from "@trevana/team-contracts";
import { formatMinutes } from "@trevana/team-domain";

const day = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** "Nov 10 – Nov 23". */
export function sprintDates(sprint: Pick<Sprint, "startDate" | "endDate">): string {
  return `${day(sprint.startDate)} – ${day(sprint.endDate)}`;
}

/** "Sprint 4 · Close November". */
export function sprintTitle(sprint: Pick<Sprint, "number" | "goal">): string {
  return sprint.goal ? `Sprint ${sprint.number} · ${sprint.goal}` : `Sprint ${sprint.number}`;
}

/** "18h planned of 32h", plus the tasks with no estimate. */
export function capacityText(
  sprint: Pick<Sprint, "plannedMinutes" | "capacityMinutes" | "unestimatedCount">,
): string {
  const base = `${formatMinutes(sprint.plannedMinutes)} planned of ${formatMinutes(sprint.capacityMinutes)}`;
  if (sprint.unestimatedCount === 0) return base;
  const n = sprint.unestimatedCount;
  return `${base} · ${n} ${n === 1 ? "task has" : "tasks have"} no estimate`;
}

export const FIT_LABELS: Record<Sprint["fit"], string> = {
  FITS: "Fits the team's time",
  TIGHT: "Tight: close to the team's time",
  OVER: "More than the team has time for",
};

/** How full the capacity bar is, 0 to 100 (an overfull sprint shows a full bar). */
export function capacityPercent(sprint: Pick<Sprint, "plannedMinutes" | "capacityMinutes">) {
  if (sprint.capacityMinutes <= 0) return sprint.plannedMinutes > 0 ? 100 : 0;
  return Math.min(100, Math.round((sprint.plannedMinutes / sprint.capacityMinutes) * 100));
}

/** "Usually about 30h a sprint" (the team's, from the last three). */
export function velocityText(list: Pick<SprintList, "velocity">): string | null {
  const avg = list.velocity.averageMinutes;
  return avg === null ? null : `The team usually finishes about ${formatMinutes(avg)} a sprint.`;
}

/** The running sprint, the next planned one, and the finished ones (newest first). */
export function sortSprints(sprints: readonly Sprint[]) {
  return {
    active: sprints.find((s) => s.status === "ACTIVE") ?? null,
    planned: [...sprints].filter((s) => s.status === "PLANNED").sort((a, b) => a.number - b.number),
    finished: sprints.filter((s) => s.status === "COMPLETED"),
  };
}

export interface BurndownGeometry {
  /** The remaining-work line, as an SVG path. */
  line: string;
  /** The ideal line, from the first day's work to zero. */
  ideal: { x1: number; y1: number; x2: number; y2: number };
  /** The highest value drawn (for the axis label). */
  maxMinutes: number;
}

/** Scales the burndown into a width × height box with `pad` around it. */
export function burndownGeometry(
  points: readonly BurndownPoint[],
  width: number,
  height: number,
  pad: number,
): BurndownGeometry | null {
  if (points.length < 2) return null;
  const max = Math.max(
    1,
    ...points.map((p) => Math.max(p.idealMinutes, p.scopeMinutes ?? 0, p.remainingMinutes ?? 0)),
  );
  const x = (i: number) => pad + (i / (points.length - 1)) * (width - 2 * pad);
  const y = (m: number) => pad + (1 - m / max) * (height - 2 * pad);
  const known = points
    .map((p, i) => ({ p, i }))
    .filter(
      (k): k is { p: BurndownPoint & { remainingMinutes: number }; i: number } =>
        k.p.remainingMinutes !== null,
    );
  const line = known
    .map(
      (k, n) => `${n === 0 ? "M" : "L"}${x(k.i).toFixed(1)},${y(k.p.remainingMinutes).toFixed(1)}`,
    )
    .join(" ");
  return {
    line,
    ideal: {
      x1: x(0),
      y1: y(points[0]!.idealMinutes),
      x2: x(points.length - 1),
      y2: y(points.at(-1)!.idealMinutes),
    },
    maxMinutes: max,
  };
}
