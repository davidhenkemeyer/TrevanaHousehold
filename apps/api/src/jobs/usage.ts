/**
 * The owner's usage emails, sent only when USAGE_REPORT_TO is set:
 *   - sendUsageReport: daily, the last 24 hours (see modules/usage);
 *   - sendSignupAlerts: hourly with SIGNUP_ALERTS=true, the accounts made in
 *     the previous full hour (nothing is sent when there are none).
 * Both work on fixed windows ending at the job's own time, so they keep no
 * state; a run that's missed (the API was down) is simply skipped.
 */
import type { FastifyBaseLogger } from "fastify";
import type { Deps } from "../deps.js";
import { signupAlertEmail, usageEmail } from "../modules/usage/report.js";
import { collectUsage, newAccounts } from "../modules/usage/service.js";

const HOUR_MS = 3_600_000;

type UsageDeps = Pick<Deps, "db" | "now" | "email"> & { config: Pick<Deps["config"], "usage"> };
type Log = Pick<FastifyBaseLogger, "info" | "warn">;

/** Emails the last 24 hours' numbers. Returns whether it sent. */
export async function sendUsageReport(deps: UsageDeps, log: Log): Promise<boolean> {
  const to = deps.config.usage?.reportTo;
  if (!to || !deps.email.available) return false;
  const now = deps.now();
  const report = await collectUsage(deps.db, {
    from: new Date(now.getTime() - 24 * HOUR_MS),
    to: now,
  });
  await deps.email.send({ to, ...usageEmail(report) });
  log.info(
    { newAccounts: report.accounts.new, active: report.people.active },
    "Sent the usage report",
  );
  return true;
}

/** Emails the accounts made in the previous full hour, if any. Returns how many. */
export async function sendSignupAlerts(deps: UsageDeps, log: Log): Promise<number> {
  const usage = deps.config.usage;
  if (!usage?.signupAlerts || !deps.email.available) return 0;
  const end = Math.floor(deps.now().getTime() / HOUR_MS) * HOUR_MS;
  const accounts = await newAccounts(deps.db, { from: new Date(end - HOUR_MS), to: new Date(end) });
  if (accounts.length === 0) return 0;
  await deps.email.send({ to: usage.reportTo, ...signupAlertEmail(accounts) });
  log.info({ accounts: accounts.length }, "Sent a sign-up alert");
  return accounts.length;
}
