/** Dates as the Focus app shows them. Dates from the API are "YYYY-MM-DD" in the person's time zone. */

/** The browser's time zone, for setting up Focus. */
export function browserZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Chicago";
  } catch {
    return "America/Chicago";
  }
}

const asUtc = (date: string) =>
  new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)));

/** "Tue, Nov 10". */
export function shortDate(date: string): string {
  return asUtc(date).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** "Tuesday, November 10". */
export function longDate(date: string): string {
  return asUtc(date).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** `date` plus `days`, as "YYYY-MM-DD". */
export function addDays(date: string, days: number): string {
  const d = asUtc(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Days 0 (Sun) – 6 (Sat), labeled, for the step schedule picker. */
export const WEEKDAYS = [
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
  { value: 0, label: "Sun" },
] as const;

/** Today's date in a time zone, as "YYYY-MM-DD". */
export function todayIn(timeZone: string, now = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone });
}
