/**
 * Showing a family's plan: the one-line status, the list of what Pro adds,
 * and spotting "this needs Pro" errors. The API decides what a family can do;
 * this only words it.
 */
import type { Plan } from "@trevana/contracts";
import {
  BASIC_TERMS,
  CURRENT_BASIC_TERMS,
  type ProFeature,
  STARTER_CHORES,
  isBasicStarter,
} from "@trevana/domain";
import { ApiError } from "@trevana/ui/client";

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** Whole days from now until `iso`, at least 1 while it's still ahead. */
export function daysLeft(iso: string, now: Date): number {
  const ms = new Date(iso).getTime() - now.getTime();
  return Math.max(ms > 0 ? 1 : 0, Math.ceil(ms / 86_400_000));
}

/** "Pro trial · 9 days left", "Pro · renews Dec 11", "Pro · ends Dec 11", "Basic (free)". */
export function planHeadline(plan: Plan, now: Date): string {
  if (plan.tier === "BASIC") return "Basic (free)";
  if (plan.reason === "TRIAL" && plan.endsAt) {
    const left = daysLeft(plan.endsAt, now);
    return `Pro trial · ${left} ${left === 1 ? "day" : "days"} left`;
  }
  if (plan.endsAt === null || new Date(plan.endsAt).getUTCFullYear() >= 9999) return "Pro";
  return plan.willRenew ? `Pro · renews ${day(plan.endsAt)}` : `Pro · ends ${day(plan.endsAt)}`;
}

/** A family's version of Basic (the current one while the plan is loading). */
function basicOf(plan: Pick<Plan, "basicTerms"> | undefined) {
  return BASIC_TERMS[plan?.basicTerms ?? CURRENT_BASIC_TERMS];
}

/** "Basic keeps the last 7 days." */
function historyLine(days: number | null): string {
  return days === null ? "Basic keeps everything." : `Basic keeps the last ${days} days.`;
}

/** What Pro adds over this family's Basic, in the order the Pro screen lists it. */
export function proPerks(
  plan: Pick<Plan, "basicTerms"> | undefined,
): { title: string; detail: string }[] {
  const basic = basicOf(plan);
  const { maxParents, maxKids, historyDays } = basic.limits;
  const perks: { title: string; detail: string; feature?: ProFeature }[] = [
    { title: "Room for everyone", detail: `More than ${maxParents} parents and ${maxKids} kids.` },
    {
      title: "Photo proof",
      detail: "Kids snap a photo when they're done, with reference photos and pins.",
    },
    {
      title: "Real-money allowance",
      detail: "Track what each kid has earned and what you've paid out.",
    },
    {
      title: "Rewards catalog and job board",
      detail: "Kids trade points for rewards and claim paid extra jobs.",
    },
    {
      title: "Badges",
      detail: "Kids collect badges for milestones, streaks, and mastering chores.",
      feature: "badges",
    },
    { title: "Family goal", detail: "Everyone's XP fills one bar toward a family treat." },
    {
      title: "Monthly targets",
      detail: "Each person's chores done this month, with a target you set (like 80%).",
    },
    {
      title: "The full starter list",
      detail: `All ${STARTER_CHORES.length} ready-made chores. Basic has ${STARTER_CHORES.filter(isBasicStarter).length}.`,
      feature: "fullStarterList",
    },
    {
      title: "Daily text messages",
      detail: "Today's chores by text, with a one-tap link into the app.",
    },
    { title: "Full history", detail: historyLine(historyDays) },
  ];
  // Leave out what this family's Basic already has.
  return perks
    .filter((p) => p.feature === undefined || !basic.includes.has(p.feature))
    .map(({ title, detail }) => ({ title, detail }));
}

/** This family's Basic, for the comparison. */
export function basicIncludes(plan: Pick<Plan, "basicTerms"> | undefined): string[] {
  const basic = basicOf(plan);
  const { maxParents, maxKids, historyDays } = basic.limits;
  const badges = basic.includes.has("badges");
  return [
    `Up to ${maxParents} parents and ${maxKids} kids`,
    "Automatic scheduling by age and time",
    basic.includes.has("fullStarterList")
      ? "The whole starter chore list"
      : `${STARTER_CHORES.filter(isBasicStarter).length} starter chores`,
    badges
      ? "Review, points, XP, levels, badges, and streaks"
      : "Review, points, XP, levels, and streaks",
    historyDays === null ? "All your history" : `The last ${historyDays} days of history`,
    "The daily email and the web app",
  ];
}

/** True for the API's "that's a Pro feature" answer. */
export function isProRequired(error: unknown): boolean {
  return error instanceof ApiError && error.code === "PRO_REQUIRED";
}

/** "$34.99 a year (about $2.92 a month)". */
export function yearlyLabel(yearly: string, perMonth: string | null): string {
  return perMonth ? `${yearly} a year (about ${perMonth} a month)` : `${yearly} a year`;
}

/** A Stripe amount (smallest unit, e.g. cents) as money: 3499, "usd" → "$34.99". */
export function formatPrice(amount: number, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(amount / 100);
}
