/**
 * Background jobs, scheduled with pg-boss (a job queue that lives in Postgres,
 * in its own `pgboss` schema, so there's no Redis to run).
 *
 * Every API process can run this safely: pg-boss stores schedules once, and
 * the "singleton" queue policy means only one run of each job is active at a
 * time, across all processes.
 *
 * The job logic itself lives in plain functions (planning.ts, lateness.ts, photoCleanup.ts)
 * that are tested directly and can be run by hand (`pnpm job:plan`).
 */
import type { FastifyBaseLogger } from "fastify";
import { PgBoss } from "pg-boss";
import type { AppConfig } from "../config.js";
import type { Deps } from "../deps.js";
import { reportError } from "../lib/errorTracking.js";
import { deleteExpiredLinks } from "../modules/auth/links.js";
import { cleanUpOAuth } from "../modules/oauth/service.js";
import { expireOpenJobs, expireSupersededInstances, markLateInstances } from "./lateness.js";
import { sendFocusDigests } from "./focusDigest.js";
import { sendDigests, sendInstantNotifications } from "./notifications.js";
import { cleanUpPhotos } from "./photoCleanup.js";
import { planAllFamilies } from "./planning.js";
import { sendSignupAlerts, sendUsageReport } from "./usage.js";

export const JOBS = {
  /** Hourly at :05, UTC. Idempotent, so hourly covers every family's local midnight. */
  planFamilies: { name: "plan-families", cron: "5 * * * *" },
  /** Every 5 minutes. */
  markLate: { name: "mark-late", cron: "*/5 * * * *" },
  /** Daily at 09:15 UTC (the middle of the night in the Americas); also deletes expired links and rebuilds the demo. */
  cleanUpPhotos: { name: "clean-up-photos", cron: "15 9 * * *" },
  /** Every minute: instant notifications (outside quiet hours). */
  sendInstant: { name: "send-instant-notifications", cron: "* * * * *" },
  /** Every 15 minutes: each person's daily digest, once their local digest time passes. */
  sendDigests: { name: "send-digests", cron: "*/15 * * * *" },
  /** Every 15 minutes: Trevana Focus daily emails, once each person's local time passes. */
  sendFocusDigests: { name: "send-focus-digests", cron: "*/15 * * * *" },
  /** Daily at 13:00 UTC (early morning in the Americas): the owner's usage report, if USAGE_REPORT_TO is set. */
  sendUsageReport: { name: "send-usage-report", cron: "0 13 * * *" },
  /** Hourly at :02: new accounts from the previous hour, if SIGNUP_ALERTS is on. */
  sendSignupAlerts: { name: "send-signup-alerts", cron: "2 * * * *" },
} as const;

export interface RunningJobs {
  boss: PgBoss;
  stop(): Promise<void>;
}

export async function startJobs(
  deps: Pick<Deps, "db" | "now" | "storage" | "push" | "email" | "sms" | "ntfy"> & {
    config: Pick<
      AppConfig,
      | "databaseUrl"
      | "photoRetentionDays"
      | "appUrl"
      | "apiUrl"
      | "jwtSecret"
      | "focusAppUrl"
      | "usage"
    >;
  },
  log: FastifyBaseLogger,
  options: {
    schema?: string;
    /** The public demo: built at start-up if missing, and rebuilt nightly. */
    demo?: { ensure(): Promise<void>; reset(): Promise<unknown> };
  } = {},
): Promise<RunningJobs> {
  const boss = new PgBoss({
    connectionString: deps.config.databaseUrl,
    schema: options.schema ?? "pgboss",
  });
  boss.on("error", (error) => log.error({ err: error }, "Job queue error"));
  await boss.start();

  /** Runs a job, reporting a failure (pg-boss also records it and retries next time). */
  const work = (name: string, run: () => Promise<void>) =>
    boss.work(name, async () => {
      try {
        await run();
      } catch (err) {
        reportError(err, { job: name });
        throw err;
      }
    });

  for (const job of Object.values(JOBS)) {
    await boss.createQueue(job.name, { policy: "singleton" });
    await boss.schedule(job.name, job.cron, null, { tz: "UTC" });
  }
  // Schedules live in the database, so a job removed from JOBS would keep
  // firing into a queue nobody works. Remove those.
  const current = new Set<string>(Object.values(JOBS).map((j) => j.name));
  for (const schedule of await boss.getSchedules()) {
    if (!current.has(schedule.name)) await boss.unschedule(schedule.name);
  }

  await work(JOBS.planFamilies.name, async () => {
    await planAllFamilies(deps, log);
  });
  await work(JOBS.markLate.name, async () => {
    await expireSupersededInstances(deps, log);
    await markLateInstances(deps, log);
    await expireOpenJobs(deps, log);
  });
  await work(JOBS.cleanUpPhotos.name, async () => {
    await cleanUpPhotos(deps, log);
    const links = await deleteExpiredLinks(deps);
    if (links > 0) log.info({ links }, "Deleted expired message links");
    const oauth = await cleanUpOAuth(deps);
    if (oauth > 0) log.info({ oauth }, "Deleted expired connector codes, tokens and registrations");
    if (options.demo) {
      await options.demo.reset();
      log.info("Rebuilt the demo family");
    }
  });
  await work(JOBS.sendInstant.name, async () => {
    await sendInstantNotifications(deps, log);
  });
  await work(JOBS.sendDigests.name, async () => {
    await sendDigests(deps, log);
  });
  await work(JOBS.sendFocusDigests.name, async () => {
    await sendFocusDigests(deps, log);
  });
  await work(JOBS.sendUsageReport.name, async () => {
    await sendUsageReport(deps, log);
  });
  await work(JOBS.sendSignupAlerts.name, async () => {
    await sendSignupAlerts(deps, log);
  });

  if (options.demo) {
    // Not fatal: the app works without the demo.
    await options.demo
      .ensure()
      .catch((err: unknown) => log.error({ err }, "Couldn't build the demo"));
  }
  log.info({ jobs: Object.values(JOBS).map((j) => j.name) }, "Background jobs started");
  return {
    boss,
    // Graceful: let a running job finish (up to 30 s) before closing connections.
    stop: () => boss.stop({ graceful: true, timeout: 30_000 }),
  };
}
