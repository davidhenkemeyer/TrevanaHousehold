/**
 * The words (and simple HTML) of the emails Trevana sends. They live here,
 * like notification wording, so every sender says the same thing.
 *
 * Every email has a plain-text part (read by some clients and by spam
 * filters) and a small, table-free HTML part with inline styles, which is
 * what email clients reliably render. Names and other inserted text are
 * escaped.
 */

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
const BUTTON = "#047857"; // emerald, AA with white text
const TEXT = "#0F172A";
const MUTED = "#475569";

function layout(paragraphs: string[], button: { label: string; url: string }, footer: string) {
  const body = paragraphs
    .map((p) => `<p style="margin:0 0 16px;line-height:1.5;color:${TEXT}">${escapeHtml(p)}</p>`)
    .join("");
  return [
    `<div style="font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;max-width:480px;margin:0 auto;padding:24px">`,
    `<p style="margin:0 0 24px;font-weight:700;font-size:18px;color:${TEXT}">Trevana Family</p>`,
    body,
    `<p style="margin:24px 0"><a href="${escapeHtml(button.url)}" style="display:inline-block;background:${BUTTON};color:#FFFFFF;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:12px">${escapeHtml(button.label)}</a></p>`,
    `<p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:${MUTED}">If the button doesn't work, copy this link into your browser:<br><a href="${escapeHtml(button.url)}" style="color:${MUTED};word-break:break-all">${escapeHtml(button.url)}</a></p>`,
    `<p style="margin:16px 0 0;font-size:13px;line-height:1.5;color:${MUTED}">${escapeHtml(footer)}</p>`,
    `</div>`,
  ].join("");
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

/** After sign-up: confirm the address, so daily summaries can go to it. */
export function verifyEmailEmail(input: { name: string; url: string }): EmailContent {
  const lines = [
    `Hi ${firstName(input.name)}, welcome to Trevana Family!`,
    "Please confirm your email address. Once it's confirmed, Trevana can send you a short daily summary of your family's chores, with a link straight into the app.",
  ];
  const footer = "Didn't sign up for Trevana? You can ignore this email.";
  return {
    subject: "Confirm your email for Trevana",
    text: `${lines.join("\n\n")}\n\nConfirm: ${input.url}\n\n${footer}\n`,
    html: layout(lines, { label: "Confirm my email", url: input.url }, footer),
  };
}
