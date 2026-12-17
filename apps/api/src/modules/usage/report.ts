/**
 * The owner's usage emails and the `stats` command's table, from numbers
 * collected by service.ts. Pure: no database, no clock.
 */
import { type EmailContent, escapeHtml } from "@trevana/domain";
import type { NewAccount, UsageReport } from "./service.js";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The report as labelled lines, grouped: shared by the email and the command. */
export function usageSections(r: UsageReport): { title: string; lines: string[] }[] {
  return [
    {
      title: "People",
      lines: [
        `New accounts: ${r.accounts.new}${r.accounts.newKidProfiles ? ` (plus ${plural(r.accounts.newKidProfiles, "kid profile")})` : ""}`,
        `Active people: ${r.people.active}`,
        `Sign-ins: ${r.people.signIns}`,
        `Demo visits: ${r.demoSignIns}`,
        `Feedback messages: ${r.feedback}`,
      ],
    },
    {
      title: "Trevana Family",
      lines: [
        `New families: ${r.family.new}`,
        `Active families: ${r.family.active} of ${r.family.total}`,
        `Pro: ${r.family.paying} paying, ${r.family.gifted} on a gift, ${r.family.trialing} in the trial`,
      ],
    },
    {
      title: "Trevana Team",
      lines: [
        `New workspaces: ${r.team.new}`,
        `Active workspaces: ${r.team.active} of ${r.team.total}`,
      ],
    },
    {
      title: "Trevana Focus",
      lines: [
        `New people: ${r.focus.new}`,
        `Active people: ${r.focus.active} of ${r.focus.total}`,
        `In the trial: ${r.focus.trialing}`,
        `Paying: ${focusPaying(r)} (Basic ${r.focus.paying.BASIC}, Silver ${r.focus.paying.SILVER}, Gold ${r.focus.paying.GOLD}); on a gift: ${r.focus.gifted}`,
        `Coach: ${plural(r.focus.aiCalls, "AI call")}, ${dollars(r.focus.aiCostMicros)}`,
      ],
    },
  ];
}

const focusPaying = (r: UsageReport) =>
  r.focus.paying.BASIC + r.focus.paying.SILVER + r.focus.paying.GOLD;

const TEXT = "#0F172A";
const MUTED = "#475569";

function html(heading: string, sections: { title: string; lines: string[] }[], foot: string) {
  const body = sections
    .map(
      (s) =>
        `<p style="margin:16px 0 4px;font-weight:700;color:${TEXT}">${escapeHtml(s.title)}</p>` +
        `<ul style="margin:0;padding-left:20px;line-height:1.6;color:${TEXT}">${s.lines
          .map((l) => `<li>${escapeHtml(l)}</li>`)
          .join("")}</ul>`,
    )
    .join("");
  return [
    `<div style="font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;max-width:480px;margin:0 auto;padding:24px">`,
    `<p style="margin:0 0 8px;font-weight:700;font-size:18px;color:${TEXT}">${escapeHtml(heading)}</p>`,
    body,
    `<p style="margin:24px 0 0;font-size:13px;line-height:1.5;color:${MUTED}">${escapeHtml(foot)}</p>`,
    `</div>`,
  ].join("");
}

const FOOT =
  "Active means they opened an app or did something in it. The public demo is left out. Sent because USAGE_REPORT_TO is set on the API.";

/** The daily summary: "Trevana, last 24 hours: 4 new accounts, 23 active people". */
export function usageEmail(r: UsageReport): EmailContent {
  const subject = `Trevana, last 24 hours: ${plural(r.accounts.new, "new account")}, ${plural(r.people.active, "active person", "active people")}`;
  const sections = usageSections(r);
  const range = `${r.from.toISOString().slice(0, 16).replace("T", " ")} to ${r.to.toISOString().slice(0, 16).replace("T", " ")} UTC`;
  const text = [
    subject,
    range,
    "",
    ...sections.flatMap((s) => [s.title, ...s.lines.map((l) => `- ${l}`), ""]),
    FOOT,
    "",
  ].join("\n");
  return { subject, text, html: html(subject, [{ title: range, lines: [] }, ...sections], FOOT) };
}

/** The hourly alert when people sign up: who, and which apps they've set up so far. */
export function signupAlertEmail(accounts: readonly NewAccount[]): EmailContent {
  const subject = `Trevana: ${plural(accounts.length, "new account")}`;
  const lines = accounts.map(
    (a) =>
      `${a.displayName} <${a.email}>, ${a.createdAt.toISOString().slice(11, 16)} UTC: ${
        a.apps.length > 0 ? a.apps.join(", ") : "nothing set up yet"
      }`,
  );
  const foot = "Sent because SIGNUP_ALERTS is on. The daily summary has the totals.";
  return {
    subject,
    text: [subject, "", ...lines.map((l) => `- ${l}`), "", foot, ""].join("\n"),
    html: html(subject, [{ title: "New accounts", lines }], foot),
  };
}

/** The `stats` command: one column per window (e.g. 24 hours, 7 days, 30 days). */
export function usageTable(columns: readonly { label: string; report: UsageReport }[]): string {
  const rows: [string, (r: UsageReport) => number | string][] = [
    ["New accounts", (r) => r.accounts.new],
    ["New kid profiles", (r) => r.accounts.newKidProfiles],
    ["Active people", (r) => r.people.active],
    ["Sign-ins", (r) => r.people.signIns],
    ["Demo visits", (r) => r.demoSignIns],
    ["Feedback", (r) => r.feedback],
    ["Family: new families", (r) => r.family.new],
    ["Family: active families", (r) => r.family.active],
    ["Team: new workspaces", (r) => r.team.new],
    ["Team: active workspaces", (r) => r.team.active],
    ["Focus: new people", (r) => r.focus.new],
    ["Focus: active people", (r) => r.focus.active],
    ["Focus: paying", focusPaying],
    ["Focus: AI calls", (r) => r.focus.aiCalls],
    ["Focus: AI cost", (r) => dollars(r.focus.aiCostMicros)],
  ];
  const width = Math.max(...rows.map(([name]) => name.length));
  const cell = (v: string | number) => String(v).padStart(10);
  const header = `${"".padEnd(width)}${columns.map((c) => cell(c.label)).join("")}`;
  const body = rows.map(
    ([name, get]) => `${name.padEnd(width)}${columns.map((c) => cell(get(c.report))).join("")}`,
  );
  const latest = columns.at(-1)?.report;
  const totals = latest
    ? [
        "",
        `Totals now: ${plural(latest.accounts.total, "account")} with an email, ${plural(latest.family.total, "family", "families")}, ${plural(latest.team.total, "workspace")}, ${plural(latest.focus.total, "Focus person", "Focus people")}.`,
        `Family Pro: ${latest.family.paying} paying, ${latest.family.gifted} on a gift, ${latest.family.trialing} in the trial. Focus trials running: ${latest.focus.trialing}.`,
      ]
    : [];
  return [header, ...body, ...totals].join("\n");
}

/** Millionths of a dollar as "$1.23". */
export function dollars(micros: number): string {
  return `$${(micros / 1_000_000).toFixed(2)}`;
}
