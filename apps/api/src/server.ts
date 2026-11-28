/**
 * Process entry point: load config, connect, start background jobs (unless
 * RUN_JOBS=false), listen, and shut down cleanly.
 */
import { buildApp, createDeps } from "./app.js";
import { loadConfig } from "./config.js";
import { createDb } from "./db.js";
import { type RunningJobs, startJobs } from "./jobs/index.js";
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
const db = createDb(config.databaseUrl);
const storage = createS3Storage(config.storage);
// One of each, shared by the API and its jobs (in development, so the dev
// outboxes show the jobs' emails and texts too).
const email = createEmailSender(config);
const push = createPushSender(config);
const sms = createSmsSender(config);
const app = await buildApp({ config, db, storage, email, push, sms });
// The same pieces for the jobs (the demo is built through the full services).
const deps = createDeps({ config, db, storage, email, push, sms });
let jobs: RunningJobs | undefined;

const shutdown = async (signal: string) => {
  app.log.info({ signal }, "Shutting down");
  await app.close();
  await jobs?.stop();
  await db.$disconnect();
  await flushErrors();
  process.exit(0);
};
process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));

try {
  if (config.storage.createBucket) {
    // Development: make sure local storage has the bucket. A failure isn't fatal;
    // everything except photos works without storage.
    await storage
      .ensureBucket()
      .catch((err: unknown) =>
        app.log.warn({ err }, "Photo storage unavailable; run `pnpm db:up` for photos"),
      );
  }
  if (config.runJobs) {
    jobs = await startJobs(deps, app.log, {
      demo: { ensure: () => ensureDemo(deps), reset: () => resetDemo(deps) },
    });
  }
  await app.listen({ port: config.port, host: config.host });
} catch (error) {
  app.log.fatal({ err: error }, "Failed to start");
  await jobs?.stop();
  await db.$disconnect();
  process.exit(1);
}
