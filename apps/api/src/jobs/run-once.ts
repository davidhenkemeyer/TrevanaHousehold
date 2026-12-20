/**
 * Runs one job immediately, without the scheduler. For local development and
 * operations: `pnpm --filter @trevana/api job:plan`, `job:mark-late`, `job:cleanup-photos`, `job:send-instant`, `job:send-digests`, `job:send-focus-digests`, or `job:send-usage-report`;
 * and `stats` (usage numbers, printed).
 */
import pino from "pino";
import { loadConfig } from "../config.js";
import { createDb } from "../db.js";
import {
  createBilling,
  createEmailSender,
  createNtfySender,
  createPushSender,
  createSmsSender,
} from "../lib/senders.js";
import { createS3Storage } from "../lib/storage/s3.js";
import { sendFocusDigests } from "./focusDigest.js";
import { sendDigests, sendInstantNotifications } from "./notifications.js";
import { expireOpenJobs, expireSupersededInstances, markLateInstances } from "./lateness.js";
import { cleanUpPhotos } from "./photoCleanup.js";
import { planAllFamilies } from "./planning.js";
import { sendSignupAlerts, sendUsageReport } from "./usage.js";
import { usageTable } from "../modules/usage/report.js";
import { collectUsage } from "../modules/usage/service.js";
import { createDeps } from "../app.js";
import { createGiftCode, grantPro } from "../modules/billing/service.js";
import { resetDemo } from "../modules/demo/service.js";
import { createFocusGiftCode, grantFocus } from "../modules/focus/billing/service.js";
import { createFocusPortalConfiguration } from "../lib/billing/focus.js";
import { FOCUS_PLAN_TIERS, type FocusPlanTier } from "@trevana/focus-domain";

const isFocusTier = (value: string): value is FocusPlanTier =>
  (FOCUS_PLAN_TIERS as readonly string[]).includes(value);

const job = process.argv[2];
const config = loadConfig();
const log = pino({ level: config.logLevel });
const db = createDb(config.databaseUrl);
const deps = {
  config,
  db,
  storage: createS3Storage(config.storage),
  push: createPushSender(config),
  email: createEmailSender(config),
  sms: createSmsSender(config),
  ntfy: createNtfySender(config),
  billing: createBilling(config),
  now: () => new Date(),
};

try {
  if (job === "storage-setup") {
    // One-time production bucket setup (CORS for the web app, photo lifecycle).
    const expireProofsAfterDays = config.photoRetentionDays + 30;
    await deps.storage.configureBucket({
      corsOrigins: config.storage.corsOrigins,
      expireProofsAfterDays,
    });
    console.log({
      bucket: config.storage.bucket,
      corsOrigins: config.storage.corsOrigins,
      expireProofsAfterDays,
    });
  } else if (job === "plan") {
    console.log(await planAllFamilies(deps, log));
  } else if (job === "mark-late") {
    console.log({
      missed: await expireSupersededInstances(deps, log),
      marked: await markLateInstances(deps, log),
      expiredJobs: await expireOpenJobs(deps, log),
    });
  } else if (job === "cleanup-photos") {
    console.log(await cleanUpPhotos(deps, log));
  } else if (job === "send-instant") {
    console.log({ sent: await sendInstantNotifications(deps, log) });
  } else if (job === "send-digests") {
    console.log({ digests: await sendDigests(deps, log) });
  } else if (job === "send-focus-digests") {
    console.log({ focusDigests: await sendFocusDigests(deps, log) });
  } else if (job === "stats") {
    // Usage over the last 24 hours, 7 days, and 30 days (read-only).
    const now = deps.now();
    const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
    const columns = [
      { label: "24 hours", report: await collectUsage(db, { from: ago(1), to: now }) },
      { label: "7 days", report: await collectUsage(db, { from: ago(7), to: now }) },
      { label: "30 days", report: await collectUsage(db, { from: ago(30), to: now }) },
    ];
    console.log(usageTable(columns));
  } else if (job === "send-usage-report") {
    console.log({
      usageReport: await sendUsageReport(deps, log),
      signupAlerts: await sendSignupAlerts(deps, log),
    });
  } else if (job === "gift-code") {
    // gift:code --days 365 [--uses 1] [--expires YYYY-MM-DD] [--note "Beta testers"]
    const args = process.argv.slice(3);
    const opt = (name: string) => {
      const i = args.indexOf(`--${name}`);
      return i >= 0 ? args[i + 1] : undefined;
    };
    const expires = opt("expires");
    const code = await createGiftCode(deps, {
      days: Number(opt("days")),
      uses: Number(opt("uses") ?? 1),
      expiresAt: expires ? new Date(`${expires}T23:59:59Z`) : null,
      note: opt("note") ?? "",
    });
    console.log(`Gift code: ${code}  (enter it on the Pro screen under "Have a code?")`);
  } else if (job === "focus-gift-code") {
    // focus:gift-code --tier GOLD --days 90 [--uses 1] [--expires YYYY-MM-DD] [--note "Beta testers"]
    const args = process.argv.slice(3);
    const opt = (name: string) => {
      const i = args.indexOf(`--${name}`);
      return i >= 0 ? args[i + 1] : undefined;
    };
    const tier = (opt("tier") ?? "").toUpperCase();
    if (!isFocusTier(tier)) {
      console.error(
        "Usage: focus:gift-code --tier BASIC|SILVER|GOLD --days N [--uses N] [--expires YYYY-MM-DD] [--note ...]",
      );
      process.exitCode = 1;
    } else {
      const expires = opt("expires");
      const code = await createFocusGiftCode(deps, {
        tier,
        days: Number(opt("days")),
        uses: Number(opt("uses") ?? 1),
        expiresAt: expires ? new Date(`${expires}T23:59:59Z`) : null,
        note: opt("note") ?? "",
      });
      console.log(
        `Focus gift code: ${code}  (enter it on Focus's plan page, under "Have a code?")`,
      );
    }
  } else if (job === "focus-grant") {
    // A gift of a Focus plan: focus-grant <userId> <BASIC|SILVER|GOLD> <YYYY-MM-DD>.
    const [userId, tierArg, until] = process.argv.slice(3);
    const tier = (tierArg ?? "").toUpperCase();
    const end = until ? new Date(`${until}T23:59:59Z`) : null;
    if (!userId || !isFocusTier(tier) || !end || Number.isNaN(end.getTime())) {
      console.error("Usage: focus:grant <userId> <BASIC|SILVER|GOLD> <YYYY-MM-DD>");
      process.exitCode = 1;
    } else {
      await grantFocus(deps, userId, tier, end);
      console.log({ userId, tier, until: end.toISOString() });
    }
  } else if (job === "stripe-focus-portal") {
    // Makes Focus's billing-portal configuration; set its id as STRIPE_FOCUS_PORTAL_CONFIG.
    const secretKey = process.env.STRIPE_SECRET_KEY;
    if (!secretKey) {
      console.error("Set STRIPE_SECRET_KEY (the live key for production) first.");
      process.exitCode = 1;
    } else {
      const id = await createFocusPortalConfiguration(secretKey, {
        privacyUrl: `${config.appUrl}/privacy`,
        termsUrl: `${config.appUrl}/terms`,
        returnUrl: `${config.focusAppUrl}/plan`,
      });
      console.log(`STRIPE_FOCUS_PORTAL_CONFIG=${id}`);
    }
  } else if (job === "reset-demo") {
    console.log({ demoFamily: await resetDemo(createDeps(deps)) });
  } else if (job === "grant-pro") {
    // A gift of Pro (support, friends and family): grant-pro <familyId> <YYYY-MM-DD>.
    const [familyId, until] = process.argv.slice(3);
    const end = until ? new Date(`${until}T23:59:59Z`) : null;
    if (!familyId || !end || Number.isNaN(end.getTime())) {
      console.error("Usage: grant:pro <familyId> <YYYY-MM-DD>");
      process.exitCode = 1;
    } else {
      await grantPro(deps, familyId, end);
      console.log({ familyId, proUntil: end.toISOString() });
    }
  } else {
    console.error(
      "Usage: run-once.ts <plan | mark-late | cleanup-photos | send-instant | send-digests | send-focus-digests | send-usage-report | stats | storage-setup | grant-pro | gift-code | focus-gift-code | focus-grant | stripe-focus-portal | reset-demo>",
    );
    process.exitCode = 1;
  }
} finally {
  await db.$disconnect();
}
