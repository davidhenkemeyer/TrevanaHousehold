/**
 * Standalone background worker: runs the scheduled jobs without serving HTTP.
 * Use it when jobs should run separately from the API (set RUN_JOBS=false on
 * the API processes). For a single small deployment, the API runs jobs itself.
 */
import pino from "pino";
import { loadConfig } from "./config.js";
import { createDb } from "./db.js";
import { createDeps } from "./app.js";
import { startJobs } from "./jobs/index.js";
import { ensureDemo, resetDemo } from "./modules/demo/service.js";
import { createEmailSender, createPushSender, createSmsSender } from "./lib/senders.js";
import { createS3Storage } from "./lib/storage/s3.js";
import { flushErrors, initErrorTracking } from "./lib/errorTracking.js";

const config = loadConfig();
initErrorTracking({
  dsn: config.sentryDsn,
  environment: config.environment,
  release: process.env.FLY_IMAGE_REF,
});
const log = pino({ level: config.logLevel });
const db = createDb(config.databaseUrl);
const deps = createDeps({
  config,
  db,
  storage: createS3Storage(config.storage),
  push: createPushSender(config),
  email: createEmailSender(config),
  sms: createSmsSender(config),
});
const jobs = await startJobs(deps, log, {
  demo: { ensure: () => ensureDemo(deps), reset: () => resetDemo(deps) },
});

const shutdown = async (signal: string) => {
  log.info({ signal }, "Worker shutting down");
  await jobs.stop();
  await db.$disconnect();
  await flushErrors();
  process.exit(0);
};
process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
