/**
 * The words (and simple HTML) of the emails Trevana sends. They live here,
 * like notification wording, so every sender says the same thing.
 *
 * Every email has a plain-text part (read by some clients and by spam
 * filters) and a small, table-free HTML part with inline styles, which is
 * what email clients reliably render. Names and other inserted text are
 * escaped.
 */

import { type DigestSummary, digestText } from "./notifications.js";

/** Which Trevana app an account email is about (and whose page its link opens). */
export type EmailApp = "family" | "team" | "focus";
const APP_NAMES: Record<EmailApp, string> = {
  family: "Trevana Family",
  team: "Trevana Team",
  focus: "Trevana Focus",
};

export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

/** Escapes text for HTML element content and attribute values. */
export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] || "there";

/** Brand colors for email (emails can't use the app's tokens package at runtime). */
const BUTTON = "#3B3FA8"; // Starlight night indigo, AA with white text
const TEXT = "#0F172A";
const MUTED = "#475569";

function layout(
  paragraphs: string[],
  button: { label: string; url: string },
  footer: string,
  extra: {
    list?: string[];
    footerLink?: { label: string; url: string };
    /** The app named at the top (Trevana Family unless said). */
    app?: EmailApp;
  } = {},
) {
  const body = paragraphs
    .map((p) => `<p style="margin:0 0 16px;line-height:1.5;color:${TEXT}">${escapeHtml(p)}</p>`)
    .join("");
  const list =
    extra.list && extra.list.length > 0
      ? `<ul style="margin:0 0 16px;padding-left:20px;line-height:1.6;color:${TEXT}">${extra.list
          .map((item) => `<li>${escapeHtml(item)}</li>`)
          .join("")}</ul>`
      : "";
  const footerLink = extra.footerLink
    ? ` <a href="${escapeHtml(extra.footerLink.url)}" style="color:${MUTED}">${escapeHtml(extra.footerLink.label)}</a>`
    : "";
  return [
    `<div style="font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;max-width:480px;margin:0 auto;padding:24px">`,
    `<p style="margin:0 0 24px;font-weight:700;font-size:18px;color:${TEXT}">${APP_NAMES[extra.app ?? "family"]}</p>`,
    body,
    list,
    `<p style="margin:24px 0"><a href="${escapeHtml(button.url)}" style="display:inline-block;background:${BUTTON};color:#FFFFFF;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:12px">${escapeHtml(button.label)}</a></p>`,
    `<p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:${MUTED}">If the button doesn't work, copy this link into your browser:<br><a href="${escapeHtml(button.url)}" style="color:${MUTED};word-break:break-all">${escapeHtml(button.url)}</a></p>`,
    `<p style="margin:16px 0 0;font-size:13px;line-height:1.5;color:${MUTED}">${escapeHtml(footer)}${footerLink}</p>`,
    `</div>`,
  ].join("");
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** At most `max` names, then "and N more". */
function names(list: readonly string[], total: number, max = 6): string {
  const shown = list.slice(0, max);
  const more = total - shown.length;
  return more > 0 ? `${shown.join(", ")}, and ${more} more` : shown.join(", ");
}

const DAILY_FOOTER = "You get this because daily emails are on.";

/**
 * The daily summary by email: the same facts as the morning notification,
 * with chore names, a one-tap link, and a one-click way to stop them.
 */
export function digestEmail(input: {
  summary: DigestSummary;
  /** One-tap link into the app (a DIGEST link). */
  url: string;
  /** Turns daily emails off without signing in. */
  unsubscribeUrl: string;
}): EmailContent | null {
  const s = input.summary;
  const short = digestText(s);
  if (!short) return null;
  const lines: string[] = [];
  if (s.choresToday > 0) {
    const named = s.choreNames?.length ? `: ${names(s.choreNames, s.choresToday)}` : "";
    lines.push(`${plural(s.choresToday, "chore", "chores")} today${named}`);
  }
  if (s.toTryAgain > 0) {
    const named = s.tryAgainNames?.length ? `: ${names(s.tryAgainNames, s.toTryAgain)}` : "";
    lines.push(`${s.toTryAgain} to try again${named}`);
  }
  if (s.waitingForReview > 0) {
    lines.push(`${plural(s.waitingForReview, "chore", "chores")} waiting for your review`);
  }
  if (s.rewardRequests > 0) {
    lines.push(plural(s.rewardRequests, "reward request", "reward requests"));
  }
  if (s.updates > 0) lines.push(`${plural(s.updates, "update", "updates")} in your inbox`);

  const greeting = `Good morning, ${firstName(s.name)}! Here's your day in Trevana.`;
  const label = s.waitingForReview > 0 || s.rewardRequests > 0 ? "Review now" : "Open Trevana";
  return {
    subject: `Today: ${short.body}`,
    text: [
      greeting,
      lines.map((l) => `- ${l}`).join("\n"),
      `${label}: ${input.url}`,
      `${DAILY_FOOTER} Turn them off: ${input.unsubscribeUrl}`,
    ].join("\n\n"),
    html: layout([greeting], { label, url: input.url }, DAILY_FOOTER, {
      list: lines,
      footerLink: { label: "Turn them off", url: input.unsubscribeUrl },
    }),
  };
}

/** One instant alert by email (parents without browser notifications). */
export function instantEmail(input: {
  name: string;
  title: string;
  body: string;
  url: string;
  unsubscribeUrl: string;
}): EmailContent {
  const footer = "You get this because emails are on and this alert is set to instant.";
  return {
    subject: input.title,
    text: [
      `Hi ${firstName(input.name)},`,
      `${input.title}. ${input.body}`,
      `Open: ${input.url}`,
      `${footer} Turn emails off: ${input.unsubscribeUrl}`,
    ].join("\n\n"),
    html: layout(
      [`Hi ${firstName(input.name)},`, `${input.title}. ${input.body}`],
      { label: "Open Trevana", url: input.url },
      footer,
      { footerLink: { label: "Turn emails off", url: input.unsubscribeUrl } },
    ),
  };
}

/** "Email me a sign-in link". */
export function signInLinkEmail(input: {
  name: string;
  url: string;
  minutes: number;
}): EmailContent {
  const lines = [
    `Hi ${firstName(input.name)},`,
    `Here's your link to sign in to Trevana Family. It works once, for the next ${input.minutes} minutes.`,
  ];
  const footer =
    "Didn't ask for this? You can ignore this email; nobody can sign in without the link.";
  return {
    subject: "Your Trevana sign-in link",
    text: `${lines.join("\n\n")}\n\nSign in: ${input.url}\n\n${footer}\n`,
    html: layout(lines, { label: "Sign in to Trevana", url: input.url }, footer),
  };
}

/** What each app's daily email brings, for the welcome email. */
const DAILY_EMAIL: Record<EmailApp, string> = {
  family: "a short daily summary of your family's chores",
  team: "a short daily summary of your team's work",
  focus: "your plan for the day",
};

/**
 * After sign-up: confirm the address, so daily emails can go to it. It names
 * the app the person signed up in, and its link opens that app.
 */
export function verifyEmailEmail(input: {
  name: string;
  url: string;
  app?: EmailApp | undefined;
}): EmailContent {
  const app = input.app ?? "family";
  const lines = [
    `Hi ${firstName(input.name)}, welcome to ${APP_NAMES[app]}!`,
    `Please confirm your email address. Once it's confirmed, Trevana can send you ${DAILY_EMAIL[app]}, with a link straight into the app.`,
  ];
  const footer = "Didn't sign up for Trevana? You can ignore this email.";
  return {
    subject: `Confirm your email for ${APP_NAMES[app]}`,
    text: `${lines.join("\n\n")}\n\nConfirm: ${input.url}\n\n${footer}\n`,
    html: layout(lines, { label: "Confirm my email", url: input.url }, footer, { app }),
  };
}

/** After a password change: tell the person, so a change they didn't make doesn't go unnoticed. */
export function passwordChangedEmail(input: {
  name: string;
  url: string;
  /** The app the password was changed from (the account is shared). */
  app?: EmailApp;
}): EmailContent {
  const app = input.app ?? "family";
  const lines = [
    `Hi ${firstName(input.name)},`,
    `Your Trevana password was just changed in ${APP_NAMES[app]}, and your other devices were signed out. The same password signs you in to every Trevana app.`,
    "If you did this, there's nothing else to do.",
    'If you didn\'t, open Trevana, tap "Forgot your password?" on the sign-in screen to set a new one, then reply to this email so we can help.',
  ];
  const footer = "We send this whenever your password changes.";
  const label = `Open ${APP_NAMES[app]}`;
  return {
    subject: "Your Trevana password was changed",
    text: `${lines.join("\n\n")}\n\n${label}: ${input.url}\n\n${footer}\n`,
    html: layout(lines, { label, url: input.url }, footer, { app }),
  };
}

/** "Forgot your password?": a link that opens Change password, without the old one. */
export function passwordResetEmail(input: {
  name: string;
  url: string;
  minutes: number;
  /** The app it was asked for from; the link opens that app. */
  app?: EmailApp;
}): EmailContent {
  const app = input.app ?? "family";
  const lines = [
    `Hi ${firstName(input.name)},`,
    `Here's your link to choose a new Trevana password in ${APP_NAMES[app]}. It works once, for the next ${input.minutes} minutes. The new password signs you in to every Trevana app.`,
  ];
  const footer = "Didn't ask for this? You can ignore this email; your password stays the same.";
  return {
    subject: "Reset your Trevana password",
    text: `${lines.join("\n\n")}\n\nChoose a new password: ${input.url}\n\n${footer}\n`,
    html: layout(lines, { label: "Choose a new password", url: input.url }, footer, { app }),
  };
}

/** App feedback, to the team. Everything the sender typed is escaped by layout(). */
export function feedbackEmail(input: {
  kindLabel: string;
  name: string;
  email: string;
  message: string;
  context: readonly string[];
  appUrl: string;
}): EmailContent {
  const paragraphs = input.message
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const footer = "Reply to this email to answer them directly.";
  return {
    subject: `Trevana feedback (${input.kindLabel}) from ${firstName(input.name)}`,
    text: `${input.kindLabel} from ${input.name} <${input.email}>\n\n${input.message}\n\n${input.context.join("\n")}\n`,
    html: layout(
      [`${input.kindLabel} from ${input.name} (${input.email}):`, ...paragraphs],
      { label: "Open Trevana", url: input.appUrl },
      footer,
      { list: [...input.context] },
    ),
  };
}
