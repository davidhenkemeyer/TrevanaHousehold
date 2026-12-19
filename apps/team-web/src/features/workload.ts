/**
 * Pure helpers for the Workload screen: week labels, cell wording, and bar
 * sizes. It shows planned hours against capacity, for planning; nobody is
 * ranked. Unit-tested in sprints.test.ts.
 */
import type { TimeOff, Workload } from "@trevana/team-contracts";
import { formatMinutes } from "@trevana/team-domain";

type Cell = Workload["people"][number]["weeks"][number];

const day = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** "This week", "Next week", then "Week of Nov 23". */
export function weekLabel(index: number, start: string): string {
  if (index === 0) return "This week";
  if (index === 1) return "Next week";
  return `Week of ${day(start)}`;
}

/** "12h of 32h"; "Away" for a week off; "... no time left" for a week with no workdays left. */
export function cellText(cell: Cell): string {
  if (cell.capacityMinutes === 0 && cell.awayDays > 0 && cell.plannedMinutes === 0) return "Away";
  // No workdays left (this week, on a weekend), or no hours set for the person.
  if (cell.capacityMinutes === 0)
    return `${formatMinutes(cell.plannedMinutes)} planned, no time left`;
  return `${formatMinutes(cell.plannedMinutes)} of ${formatMinutes(cell.capacityMinutes)}`;
}

/** "Away 2 days" when someone is away part of the week. */
export function awayText(cell: Cell): string | null {
  if (cell.awayDays === 0) return null;
  return cell.awayDays === 1 ? "Away 1 day" : `Away ${cell.awayDays} days`;
}

/** How full the bar is, 0 to 100. */
export function cellPercent(cell: Cell): number {
  if (cell.capacityMinutes <= 0) return cell.plannedMinutes > 0 ? 100 : 0;
  return Math.min(100, Math.round((cell.plannedMinutes / cell.capacityMinutes) * 100));
}

/** "Nov 16" or "Nov 16 – Nov 20". */
export function timeOffText(entry: Pick<TimeOff, "startDate" | "endDate">): string {
  return entry.startDate === entry.endDate
    ? day(entry.startDate)
    : `${day(entry.startDate)} – ${day(entry.endDate)}`;
}

/** A "YYYY-MM-DD" typed by a person, or null if it isn't a real date. */
export function parseDay(input: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim());
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCDate() === Number(m[3]) ? input.trim() : null;
}

/** Today in local time, as "YYYY-MM-DD". */
export function localDay(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
