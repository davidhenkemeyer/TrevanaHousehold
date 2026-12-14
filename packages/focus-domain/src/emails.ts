/**
 * The words (and simple HTML) of Trevana Focus's emails. Same rules as the
 * rest of the suite: a plain-text part, small inline-styled HTML, inserted
 * text escaped, light backgrounds.
 */
import { type PlainTime, escapeHtml } from "@trevana/domain";

export interface FocusEmailContent {
  subject: string;
  text: string;
  html: string;
}

const BUTTON = "#7C3AED"; // Zen Violet, AA with white text
const TEXT = "#0F172A";
const MUTED = "#475569";

export const DEFAULT_FOCUS_DIGEST_TIME: PlainTime = "07:30";

/** Whether the daily email is due: once a day, after the person's chosen time. */
export function focusDigestDue(
  localDate: string,
  localTime: PlainTime,
  digestTime: PlainTime,
  lastDigestOn: string | null,
): boolean {
  return lastDigestOn !== localDate && localTime >= digestTime;
}

export interface FocusDigestGoal {
  title: string;
  /** "On track", "2 workouts behind this week". */
  paceText: string;
  /** Today's steps for this goal. */
  items: string[];
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] || "there";
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The morning email: the streak, then each goal with its pace and today's
 * steps. Null when there's nothing to say (no active goals).
 */
export function focusDigestEmail(input: {
  name: string;
  /** The overall streak, in days. */
  streak: number;
  goals: FocusDigestGoal[];
  /** One-tap link into Today. */
  url: string;
  /** Turns these emails off without signing in. */
  unsubscribeUrl: string;
}): FocusEmailContent | null {
  if (input.goals.length === 0) return null;
  const steps = input.goals.reduce((sum, g) => sum + g.items.length, 0);
  const streakPart = input.streak > 0 ? `🔥 Day ${input.streak} · ` : "";
  const subject = `${streakPart}${steps > 0 ? `${plural(steps, "thing", "things")} today` : "A rest day"}`;
  const greeting = `Good morning, ${firstName(input.name)}!`;
  const intro =
    input.streak > 0
      ? `You're on a ${plural(input.streak, "day", "days")} streak. Here's today.`
      : "Here's today. Every streak starts with one day.";
  const footer = "You get this because daily emails are on.";

  const textGoals = input.goals.map((g) =>
    [`${g.title} (${g.paceText})`, ...g.items.map((i) => `- ${i}`)].join("\n"),
  );
  const htmlGoals = input.goals
    .map((g) => {
      const items = g.items.length
        ? `<ul style="margin:4px 0 0;padding-left:20px;line-height:1.6;color:${TEXT}">${g.items
            .map((i) => `<li>${escapeHtml(i)}</li>`)
            .join("")}</ul>`
        : `<p style="margin:4px 0 0;color:${MUTED}">Nothing due today.</p>`;
      return `<div style="margin:0 0 16px"><p style="margin:0;font-weight:600;color:${TEXT}">${escapeHtml(g.title)}</p><p style="margin:2px 0 0;font-size:14px;color:${MUTED}">${escapeHtml(g.paceText)}</p>${items}</div>`;
    })
    .join("");

  const html = [
    `<div style="font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;max-width:480px;margin:0 auto;padding:24px">`,
    `<p style="margin:0 0 24px;font-weight:700;font-size:18px;color:${TEXT}">Trevana Focus</p>`,
    `<p style="margin:0 0 16px;line-height:1.5;color:${TEXT}">${escapeHtml(greeting)} ${escapeHtml(intro)}</p>`,
    htmlGoals,
    `<p style="margin:24px 0"><a href="${escapeHtml(input.url)}" style="display:inline-block;background:${BUTTON};color:#FFFFFF;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:12px">Open today</a></p>`,
    `<p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:${MUTED}">If the button doesn't work, copy this link into your browser:<br><a href="${escapeHtml(input.url)}" style="color:${MUTED};word-break:break-all">${escapeHtml(input.url)}</a></p>`,
    `<p style="margin:16px 0 0;font-size:13px;line-height:1.5;color:${MUTED}">${escapeHtml(footer)} <a href="${escapeHtml(input.unsubscribeUrl)}" style="color:${MUTED}">Turn them off</a></p>`,
    `</div>`,
  ].join("");

  return {
    subject,
    text: [
      `${greeting} ${intro}`,
      textGoals.join("\n\n"),
      `Open today: ${input.url}`,
      `${footer} Turn them off: ${input.unsubscribeUrl}`,
    ].join("\n\n"),
    html,
  };
}
