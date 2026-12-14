/**
 * Progress toward a goal, and whether it's on pace.
 *
 * Progress is computed from what the person logs (entries), never typed in as
 * a percentage. Only SELF_RATED goals use the person's own rating. Every goal
 * gets a pace ("on track", "2 workouts behind"), because "am I on pace?"
 * motivates more than a percentage.
 *
 * Progress is always measured from the goal's original start: editing the
 * target or the date never erases what happened before.
 */
import {
  type PlainDate,
  addDays,
  compareDates,
  daysBetween,
  maxDate,
  minDate,
  startOfWeekMonday,
} from "@trevana/domain";
import { WHOLE_UNITS, formatAmount, formatBare, unitWord } from "./format.js";
import { type GoalSpec, type GoalUnit, WEIGHT_UNITS, goesDown } from "./goals.js";

export const PACES = ["AHEAD", "ON_TRACK", "BEHIND", "DONE", "NOT_STARTED"] as const;
export type Pace = (typeof PACES)[number];

/** One logged value: a weight, an amount spent, one workout (1), a rating. */
export interface ProgressEntry {
  date: PlainDate;
  value: number;
}

export interface ChartPoint {
  date: PlainDate;
  value: number;
}

export interface GoalProgress {
  /** 0–100. */
  percent: number;
  pace: Pace;
  /** "Down 2.1 of 15 lb", "1 of 3 this week", "$62 of $100 this week". */
  summary: string;
  /** "0.8 lb behind pace", "On track", "Done for this week". */
  paceText: string;
  /** The number that counts now (latest or averaged weight, best time, this week's total), if any. */
  current: number | null;
  /** What to draw: values over time (weekly totals for weekly goals). */
  series: ChartPoint[];
  /** The line to compare against, when the goal has one. */
  paceLine: { from: ChartPoint; to: ChartPoint } | null;
}

/** How many days the weight average covers. */
export const WEIGHT_AVERAGE_DAYS = 7;

const clampPercent = (fraction: number) => Math.max(0, Math.min(100, Math.round(fraction * 100)));

/** Entries in date order, inside [from, to]. */
function within(
  entries: readonly ProgressEntry[],
  from: PlainDate,
  to: PlainDate,
): ProgressEntry[] {
  return entries
    .filter((e) => compareDates(e.date, from) >= 0 && compareDates(e.date, to) <= 0)
    .sort((a, b) => compareDates(a.date, b.date));
}

/** The share of the goal's time that has passed by `day` (0 at the start, 1 at the end). */
function elapsedFraction(start: PlainDate, end: PlainDate, day: PlainDate): number {
  const total = daysBetween(start, end);
  if (total <= 0) return 1;
  return Math.max(0, Math.min(1, daysBetween(start, day) / total));
}

/** "2.1 lb", "1 book", "$40": a difference in the goal's unit, for pace text. */
function gapText(unit: GoalUnit, gap: number): string {
  const n = WHOLE_UNITS.has(unit) ? Math.max(1, Math.round(gap)) : gap;
  return formatAmount(unit, n);
}

/** How far a measured goal may drift from its pace line and still be "on track". */
function tolerance(unit: GoalUnit, total: number): number {
  return WHOLE_UNITS.has(unit) ? 0.999 : Math.abs(total) * 0.05;
}

function paceFromGap(gap: number, tol: number): Pace {
  if (gap > tol) return "BEHIND";
  if (gap < -tol) return "AHEAD";
  return "ON_TRACK";
}

function paceWords(pace: Pace, unit: GoalUnit, gap: number): string {
  if (pace === "BEHIND") return `${gapText(unit, gap)} behind pace`;
  if (pace === "AHEAD") return `${gapText(unit, -gap)} ahead of pace`;
  return "On track";
}

/**
 * The progress of one goal on `today` (the person's local date).
 * `entries` are all of the goal's logged values; only those from the goal's
 * start on count.
 */
export function progressFor(
  goal: GoalSpec,
  entries: readonly ProgressEntry[],
  today: PlainDate,
): GoalProgress {
  if (compareDates(today, goal.startDate) < 0) {
    return {
      percent: 0,
      pace: "NOT_STARTED",
      summary: "Not started yet",
      paceText: `Starts ${goal.startDate}`,
      current: null,
      series: [],
      paceLine: null,
    };
  }
  switch (goal.shape) {
    case "REACH":
      return reachProgress(goal, entries, today);
    case "MILESTONE":
      return milestoneProgress(goal, entries, today);
    case "COUNT_UP":
      return countUpProgress(goal, entries, today);
    case "TIMES_PER_WEEK":
      return timesPerWeekProgress(goal, entries, today);
    case "UNDER_LIMIT":
      return underLimitProgress(goal, entries, today);
    case "DAILY":
      return dailyProgress(goal, entries, today);
    case "SELF_RATED":
      return selfRatedProgress(goal, entries, today);
  }
}

// REACH: from a start value to a target by a date.

/** The reading that counts: the latest, or for weight the average of the last 7 days of readings. */
export function currentReading(unit: GoalUnit, sorted: readonly ProgressEntry[]): number | null {
  const latest = sorted.at(-1);
  if (!latest) return null;
  if (!WEIGHT_UNITS.has(unit)) return latest.value;
  const from = addDays(latest.date, -(WEIGHT_AVERAGE_DAYS - 1));
  const recent = sorted.filter((e) => compareDates(e.date, from) >= 0);
  return recent.reduce((sum, e) => sum + e.value, 0) / recent.length;
}

/** Weight series smoothed with the same 7-day average, one point per logged day. */
function smoothed(unit: GoalUnit, sorted: readonly ProgressEntry[]): ChartPoint[] {
  const byDay = new Map<PlainDate, ProgressEntry[]>();
  for (const e of sorted) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);
  return [...byDay.keys()].map((date) => ({
    date,
    value:
      currentReading(
        unit,
        sorted.filter((e) => compareDates(e.date, date) <= 0),
      ) ?? 0,
  }));
}

function reachProgress(
  goal: GoalSpec,
  entries: readonly ProgressEntry[],
  today: PlainDate,
): GoalProgress {
  const start = goal.startValue ?? 0;
  const target = goal.targetValue ?? start;
  const end = goal.endDate ?? today;
  const sorted = within(entries, goal.startDate, today);
  const current = currentReading(goal.unit, sorted) ?? start;
  const down = goesDown(goal);
  const total = Math.abs(target - start);
  // How far you've come, counted in the goal's direction (negative if you went the wrong way).
  const done = down ? start - current : current - start;
  const reached = done >= total;
  const series = WEIGHT_UNITS.has(goal.unit)
    ? smoothed(goal.unit, sorted)
    : sorted.map((e) => ({ date: e.date, value: e.value }));
  const paceLine = {
    from: { date: goal.startDate, value: start },
    to: { date: end, value: target },
  };
  const percent = total === 0 ? 100 : clampPercent(done / total);
  const summary = `${down ? "Down" : "Up"} ${formatBare(goal.unit, Math.max(0, done))} of ${formatAmount(goal.unit, total)}`;
  if (reached)
    return {
      percent: 100,
      pace: "DONE",
      summary,
      paceText: "Target reached",
      current,
      series,
      paceLine,
    };
  if (compareDates(today, end) > 0) {
    return {
      percent,
      pace: "BEHIND",
      summary,
      paceText: `Ended ${end}`,
      current,
      series,
      paceLine,
    };
  }
  const expected = total * elapsedFraction(goal.startDate, end, today);
  const gap = expected - done;
  const pace = paceFromGap(gap, tolerance(goal.unit, total));
  return {
    percent,
    pace,
    summary,
    paceText: paceWords(pace, goal.unit, gap),
    current,
    series,
    paceLine,
  };
}

// MILESTONE: a best result by a date. The best entry counts, not the latest.

/** Lower is better for times, and whenever the target is below the start. */
export function milestoneLowerIsBetter(
  goal: Pick<GoalSpec, "unit" | "startValue" | "targetValue">,
): boolean {
  if (goal.unit === "minutes") return true;
  return goesDown(goal);
}

function milestoneProgress(
  goal: GoalSpec,
  entries: readonly ProgressEntry[],
  today: PlainDate,
): GoalProgress {
  const target = goal.targetValue ?? 0;
  const end = goal.endDate ?? today;
  const sorted = within(entries, goal.startDate, today);
  const lower = milestoneLowerIsBetter(goal);
  const better = (a: number, b: number) => (lower ? a < b : a > b);
  const start = goal.startValue ?? sorted[0]?.value ?? null;
  let best: number | null = null;
  const series: ChartPoint[] = [];
  for (const e of sorted) {
    if (best === null || better(e.value, best)) best = e.value;
    series.push({ date: e.date, value: best });
  }
  const paceLine =
    start === null
      ? null
      : { from: { date: goal.startDate, value: start }, to: { date: end, value: target } };
  const targetText = formatAmount(goal.unit, target);
  if (best === null) {
    return {
      percent: 0,
      pace: "ON_TRACK",
      summary: `Target ${targetText}`,
      paceText: "Log a result to see your pace",
      current: null,
      series,
      paceLine,
    };
  }
  const summary = `Best ${formatAmount(goal.unit, best)} · target ${targetText}`;
  const reached = lower ? best <= target : best >= target;
  if (reached)
    return {
      percent: 100,
      pace: "DONE",
      summary,
      paceText: "Target reached",
      current: best,
      series,
      paceLine,
    };
  const total = start === null ? 0 : Math.abs(target - start);
  const done = start === null ? 0 : lower ? start - best : best - start;
  const percent = total === 0 ? 0 : clampPercent(done / total);
  if (compareDates(today, end) > 0) {
    return {
      percent,
      pace: "BEHIND",
      summary,
      paceText: `Ended ${end}`,
      current: best,
      series,
      paceLine,
    };
  }
  if (total === 0)
    return {
      percent,
      pace: "ON_TRACK",
      summary,
      paceText: "On track",
      current: best,
      series,
      paceLine,
    };
  const gap = total * elapsedFraction(goal.startDate, end, today) - done;
  const pace = paceFromGap(gap, tolerance(goal.unit, total));
  return {
    percent,
    pace,
    summary,
    paceText: paceWords(pace, goal.unit, gap),
    current: best,
    series,
    paceLine,
  };
}

// COUNT_UP: add up to a total by a date.

function cumulative(sorted: readonly ProgressEntry[]): ChartPoint[] {
  const points: ChartPoint[] = [];
  let sum = 0;
  for (const e of sorted) {
    sum += e.value;
    const last = points.at(-1);
    if (last && last.date === e.date) last.value = sum;
    else points.push({ date: e.date, value: sum });
  }
  return points;
}

function countUpProgress(
  goal: GoalSpec,
  entries: readonly ProgressEntry[],
  today: PlainDate,
): GoalProgress {
  const target = goal.targetValue ?? 0;
  const end = goal.endDate ?? today;
  const sorted = within(entries, goal.startDate, minDate(today, end));
  const series = cumulative(sorted);
  const actual = series.at(-1)?.value ?? 0;
  const percent = target <= 0 ? 100 : clampPercent(actual / target);
  const summary = `${formatBare(goal.unit, actual)} of ${formatAmount(goal.unit, target)}`;
  const paceLine = { from: { date: goal.startDate, value: 0 }, to: { date: end, value: target } };
  if (actual >= target) {
    return {
      percent: 100,
      pace: "DONE",
      summary,
      paceText: "Target reached",
      current: actual,
      series,
      paceLine,
    };
  }
  if (compareDates(today, end) > 0) {
    return {
      percent,
      pace: "BEHIND",
      summary,
      paceText: `Ended ${end}`,
      current: actual,
      series,
      paceLine,
    };
  }
  const gap = target * elapsedFraction(goal.startDate, end, today) - actual;
  const pace = paceFromGap(gap, tolerance(goal.unit, target));
  return {
    percent,
    pace,
    summary,
    paceText: paceWords(pace, goal.unit, gap),
    current: actual,
    series,
    paceLine,
  };
}

// Weekly goals (TIMES_PER_WEEK, UNDER_LIMIT). Weeks run Monday to Sunday.

interface Week {
  start: PlainDate;
  /** The goal's days in this week (fewer in a first or last partial week). */
  activeDays: number;
  /** This week's target or limit, scaled for a partial week. */
  target: number;
  total: number;
}

/** The goal's weeks from its start through `through`, with totals. */
function weeksOf(
  goal: GoalSpec,
  entries: readonly ProgressEntry[],
  through: PlainDate,
  roundUp: boolean,
): Week[] {
  const perWeek = goal.targetValue ?? 0;
  const weeks: Week[] = [];
  const last = goal.endDate ? minDate(through, goal.endDate) : through;
  for (
    let ws = startOfWeekMonday(goal.startDate);
    compareDates(ws, last) <= 0;
    ws = addDays(ws, 7)
  ) {
    const from = maxDate(ws, goal.startDate);
    const weekEnd = addDays(ws, 6);
    const to = goal.endDate ? minDate(weekEnd, goal.endDate) : weekEnd;
    const activeDays = daysBetween(from, to) + 1;
    const scaled = (perWeek * activeDays) / 7;
    const total = within(entries, from, minDate(to, through)).reduce((sum, e) => sum + e.value, 0);
    weeks.push({ start: ws, activeDays, target: roundUp ? Math.ceil(scaled) : scaled, total });
  }
  return weeks;
}

function timesPerWeekProgress(
  goal: GoalSpec,
  entries: readonly ProgressEntry[],
  today: PlainDate,
): GoalProgress {
  const ended = goal.endDate !== null && compareDates(today, goal.endDate) > 0;
  const weeks = weeksOf(goal, entries, today, true);
  const thisWeek = ended ? undefined : weeks.at(-1);
  const finished = thisWeek ? weeks.slice(0, -1) : weeks;
  const met = finished.filter((w) => w.total >= w.target).length;
  const series = weeks.map((w) => ({ date: w.start, value: w.total }));
  const paceLine = weeks.length
    ? {
        from: { date: weeks[0]!.start, value: goal.targetValue ?? 0 },
        to: { date: weeks.at(-1)!.start, value: goal.targetValue ?? 0 },
      }
    : null;

  // Overall: sessions done (up to each week's target) out of all planned so far,
  // or out of the whole goal when it has an end date.
  const planned = goal.endDate
    ? weeksOf(goal, [], goal.endDate, true).reduce((sum, w) => sum + w.target, 0)
    : weeks.reduce((sum, w) => sum + w.target, 0);
  const counted = weeks.reduce((sum, w) => sum + Math.min(w.total, w.target), 0);
  const percent = planned === 0 ? 0 : clampPercent(counted / planned);
  const weeksText = finished.length ? ` · ${met} of ${finished.length} weeks met` : "";

  if (!thisWeek) {
    return {
      percent,
      pace: "DONE",
      summary: `${met} of ${finished.length} weeks met`,
      paceText: `Ended ${goal.endDate}`,
      current: null,
      series,
      paceLine,
    };
  }
  const done = thisWeek.total;
  const summary = `${done} of ${thisWeek.target} this week${weeksText}`;
  const base = { percent, summary, current: done, series, paceLine };
  if (done >= thisWeek.target) return { ...base, pace: "AHEAD", paceText: "Done for this week" };

  // Days left this week, today included (one session a day at most).
  const weekLast = goal.endDate
    ? minDate(addDays(thisWeek.start, 6), goal.endDate)
    : addDays(thisWeek.start, 6);
  const daysLeft = daysBetween(today, weekLast) + 1;
  const remaining = thisWeek.target - done;
  const elapsed = thisWeek.activeDays - daysLeft;
  const expected = Math.floor((thisWeek.target * elapsed) / thisWeek.activeDays);
  const behind = Math.max(expected - done, remaining > daysLeft ? remaining - daysLeft : 0);
  if (behind >= 1) {
    return {
      ...base,
      pace: "BEHIND",
      paceText: `${behind} ${unitWord(goal.unit, behind)} behind this week`,
    };
  }
  return { ...base, pace: "ON_TRACK", paceText: `${remaining} to go this week` };
}

function underLimitProgress(
  goal: GoalSpec,
  entries: readonly ProgressEntry[],
  today: PlainDate,
): GoalProgress {
  const ended = goal.endDate !== null && compareDates(today, goal.endDate) > 0;
  const weeks = weeksOf(goal, entries, today, false);
  const thisWeek = ended ? undefined : weeks.at(-1);
  const finished = thisWeek ? weeks.slice(0, -1) : weeks;
  const under = finished.filter((w) => w.total <= w.target).length;
  const series = weeks.map((w) => ({ date: w.start, value: w.total }));
  const limit = goal.targetValue ?? 0;
  const paceLine = weeks.length
    ? {
        from: { date: weeks[0]!.start, value: limit },
        to: { date: weeks.at(-1)!.start, value: limit },
      }
    : null;
  const percent =
    finished.length > 0
      ? clampPercent(under / finished.length)
      : thisWeek && thisWeek.total <= thisWeek.target
        ? 100
        : 0;
  const weeksText = finished.length ? ` · ${under} of ${finished.length} weeks under` : "";
  if (!thisWeek) {
    return {
      percent,
      pace: "DONE",
      summary: `${under} of ${finished.length} weeks under`,
      paceText: `Ended ${goal.endDate}`,
      current: null,
      series,
      paceLine,
    };
  }
  const spent = thisWeek.total;
  const weekLimit = thisWeek.target;
  const summary = `${formatAmount(goal.unit, spent)} of ${formatAmount(goal.unit, Math.round(weekLimit * 100) / 100)} this week${weeksText}`;
  const base = { percent, summary, current: spent, series, paceLine };
  if (spent > weekLimit) {
    return {
      ...base,
      pace: "BEHIND",
      paceText: `${formatAmount(goal.unit, round2(spent - weekLimit))} over this week`,
    };
  }
  // Ahead when spending is below where an even pace would be by the end of today.
  const weekLast = goal.endDate
    ? minDate(addDays(thisWeek.start, 6), goal.endDate)
    : addDays(thisWeek.start, 6);
  const daysLeft = daysBetween(today, weekLast) + 1;
  const evenSoFar = (weekLimit * (thisWeek.activeDays - daysLeft + 1)) / thisWeek.activeDays;
  const left = `${formatAmount(goal.unit, round2(weekLimit - spent))} left this week`;
  return { ...base, pace: spent < evenSoFar * 0.95 ? "AHEAD" : "ON_TRACK", paceText: left };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// DAILY: every day.

function dailyProgress(
  goal: GoalSpec,
  entries: readonly ProgressEntry[],
  today: PlainDate,
): GoalProgress {
  const ended = goal.endDate !== null && compareDates(today, goal.endDate) > 0;
  const last = ended ? goal.endDate! : today;
  const doneDays = new Set(
    within(entries, goal.startDate, last)
      .filter((e) => e.value > 0)
      .map((e) => e.date),
  );
  const doneToday = !ended && doneDays.has(today);
  // Days that count so far: every finished day, plus today once it's done.
  const daysSoFar = daysBetween(goal.startDate, last) + (ended || doneToday ? 1 : 0);
  const done = doneDays.size;
  const totalDays = goal.endDate ? daysBetween(goal.startDate, goal.endDate) + 1 : null;
  const percent =
    totalDays !== null
      ? clampPercent(done / totalDays)
      : daysSoFar === 0
        ? 100
        : clampPercent(done / daysSoFar);
  const summary = `${done} of ${daysSoFar} ${daysSoFar === 1 ? "day" : "days"}`;
  const series: ChartPoint[] = [];
  for (
    let d = maxDate(goal.startDate, addDays(last, -29));
    compareDates(d, last) <= 0;
    d = addDays(d, 1)
  ) {
    series.push({ date: d, value: doneDays.has(d) ? 1 : 0 });
  }
  const base = { percent, summary, current: done, series, paceLine: null };
  if (ended) return { ...base, pace: "DONE", paceText: `Ended ${goal.endDate}` };
  if (doneToday) return { ...base, pace: "AHEAD", paceText: "Done today" };
  const yesterday = addDays(today, -1);
  if (compareDates(yesterday, goal.startDate) >= 0 && !doneDays.has(yesterday)) {
    return { ...base, pace: "BEHIND", paceText: "Missed yesterday. Today's a fresh start" };
  }
  return { ...base, pace: "ON_TRACK", paceText: "Not done yet today" };
}

// SELF_RATED: a weekly rating from 1 to 10.

/** How often a self-rated goal asks for a rating. */
export const RATING_EVERY_DAYS = 7;

function selfRatedProgress(
  goal: GoalSpec,
  entries: readonly ProgressEntry[],
  today: PlainDate,
): GoalProgress {
  const sorted = within(entries, goal.startDate, today);
  const series = sorted.map((e) => ({ date: e.date, value: e.value }));
  const latest = sorted.at(-1);
  if (!latest) {
    return {
      percent: 0,
      pace: "ON_TRACK",
      summary: "Not rated yet",
      paceText: "Rate how it's going",
      current: null,
      series,
      paceLine: null,
    };
  }
  const previous = sorted.at(-2);
  const percent = clampPercent(latest.value / 10);
  const summary = `Rated ${formatAmount("rating", latest.value)}`;
  const base = { percent, summary, current: latest.value, series, paceLine: null };
  if (daysBetween(latest.date, today) >= RATING_EVERY_DAYS) {
    return { ...base, pace: "BEHIND", paceText: "Time for this week's rating" };
  }
  if (!previous || previous.value === latest.value) {
    return {
      ...base,
      pace: "ON_TRACK",
      paceText: previous ? `Steady at ${latest.value}` : "On track",
    };
  }
  return latest.value > previous.value
    ? { ...base, pace: "AHEAD", paceText: `Up from ${previous.value}` }
    : { ...base, pace: "BEHIND", paceText: `Down from ${previous.value}` };
}
