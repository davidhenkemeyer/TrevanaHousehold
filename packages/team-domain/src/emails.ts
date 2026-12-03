/**
 * The words (and simple HTML) of Trevana Team's emails. Same rules as
 * Family's: a plain-text part, small inline-styled HTML, inserted text escaped.
 */
import { escapeHtml } from "@trevana/domain";

export interface TeamEmailContent {
  subject: string;
  text: string;
  html: string;
}

const BUTTON = "#4F46E5"; // Trevana Team indigo, AA with white text
const TEXT = "#0F172A";
const MUTED = "#475569";

function layout(paragraphs: string[], button: { label: string; url: string }, footer: string) {
  const body = paragraphs
    .map((p) => `<p style="margin:0 0 16px;line-height:1.5;color:${TEXT}">${escapeHtml(p)}</p>`)
    .join("");
  return [
    `<div style="font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;max-width:480px;margin:0 auto;padding:24px">`,
    `<p style="margin:0 0 24px;font-weight:700;font-size:18px;color:${TEXT}">Trevana Team</p>`,
    body,
    `<p style="margin:24px 0"><a href="${escapeHtml(button.url)}" style="display:inline-block;background:${BUTTON};color:#FFFFFF;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:8px">${escapeHtml(button.label)}</a></p>`,
    `<p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:${MUTED}">If the button doesn't work, copy this link into your browser:<br><a href="${escapeHtml(button.url)}" style="color:${MUTED};word-break:break-all">${escapeHtml(button.url)}</a></p>`,
    `<p style="margin:16px 0 0;font-size:13px;line-height:1.5;color:${MUTED}">${escapeHtml(footer)}</p>`,
    `</div>`,
  ].join("");
}

/** An invitation to join a workspace. The link opens the Team app's join page. */
export function workspaceInviteEmail(input: {
  inviterName: string;
  workspaceName: string;
  url: string;
  expiresInDays: number;
}): TeamEmailContent {
  const subject = `${input.inviterName} invited you to ${input.workspaceName} on Trevana Team`;
  const paragraphs = [
    `${input.inviterName} invited you to join ${input.workspaceName} on Trevana Team, where your team plans its recurring work and projects.`,
    `Sign in, or create a free account with this email address, to accept. The invitation works for ${input.expiresInDays} days.`,
  ];
  const footer = "If you weren't expecting this, you can ignore it.";
  return {
    subject,
    text: [...paragraphs, `Accept: ${input.url}`, footer].join("\n\n"),
    html: layout(paragraphs, { label: "Accept the invitation", url: input.url }, footer),
  };
}
