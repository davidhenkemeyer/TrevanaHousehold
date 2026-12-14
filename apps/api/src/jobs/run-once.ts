/**
 * Runs one job immediately, without the scheduler. For local development and
 * operations: `pnpm --filter @trevana/api job:plan`, `job:mark-late`, `job:cleanup-photos`, `job:send-instant`, `job:send-digests`, or `job:send-focus-digests`.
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
import { expireOpenJobs, markLateInstances } from "./lateness.js";
import { cleanUpPhotos } from "./photoCleanup.js";
import { planAllFamilies } from "./planning.js";
import { createDeps } from "../app.js";
import { createGiftCode, grantPro } from "../modules/billing/service.js";
import { resetDemo } from "../modules/demo/service.js";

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
      "Usage: run-once.ts <plan | mark-late | cleanup-photos | send-instant | send-digests | storage-setup | grant-pro | gift-code | reset-demo>",
    );
    process.exitCode = 1;
  }
} finally {
  await db.$disconnect();
}
