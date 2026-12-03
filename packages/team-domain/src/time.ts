/**
 * Time tracking: hours logged against a task, shown next to its estimate.
 *
 * A workspace can turn it off (Workspace.timeTracking). Off hides the fields
 * and refuses new entries; entries already logged are kept, and come back if
 * it's turned on again. Nobody's logged time is ranked or compared: a person
 * sees their own, and a task shows its total against the estimate.
 */

/** Time is logged in whole minutes, at least 1 and at most a day per entry. */
export const MIN_TIME_ENTRY_MINUTES = 1;
export const MAX_TIME_ENTRY_MINUTES = 24 * 60;
/** Estimates go up to 1,000 hours. */
export const MAX_ESTIMATE_MINUTES = 1000 * 60;

export function isValidTimeEntry(minutes: number): boolean {
  return (
    Number.isInteger(minutes) &&
    minutes >= MIN_TIME_ENTRY_MINUTES &&
    minutes <= MAX_TIME_ENTRY_MINUTES
  );
}

/** 90 → "1h 30m", 45 → "45m", 120 → "2h". */
export function formatMinutes(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h === 0) return `${rest}m`;
  return rest === 0 ? `${h}h` : `${h}h ${rest}m`;
}

/** Parses what people type into minutes: "1h 30m", "90m", "2h", or a bare number of hours ("1.5"). */
export function parseDuration(input: string): number | null {
  const s = input.trim().toLowerCase();
  if (s === "") return null;
  const hm = /^(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+)\s*m)?$/.exec(s);
  if (hm && (hm[1] !== undefined || hm[2] !== undefined)) {
    const minutes = Math.round(Number(hm[1] ?? 0) * 60 + Number(hm[2] ?? 0));
    return minutes > 0 ? minutes : null;
  }
  if (/^\d+(?:\.\d+)?$/.test(s)) {
    const minutes = Math.round(Number(s) * 60);
    return minutes > 0 ? minutes : null;
  }
  return null;
}
