/**
 * Builds the Fastify app from explicit dependencies. The server (server.ts)
 * and the tests both call this, so tests exercise the real app.
 */
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance } from "fastify";
import {
  type ZodTypeProvider,
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { serverFeaturesSchema } from "@trevana/contracts";
import { z } from "zod";
import type { AppConfig } from "./config.js";
import type { Db } from "./db.js";
import type { Deps } from "./deps.js";
import { registerErrorHandling } from "./errors.js";
import { createAccessTokenService } from "./lib/accessTokens.js";
import type { Ai } from "./lib/ai/types.js";
import type { FocusBilling } from "./lib/billing/focus.js";
import type { Billing } from "./lib/billing/types.js";
import type { Outbox } from "./lib/email/outbox.js";
import {
  createBilling,
  createEmailSender,
  createFocusBilling,
  createNtfySender,
  createPushSender,
  createAi,
  createSmsSender,
} from "./lib/senders.js";
import type { NtfySender } from "./lib/ntfy/ntfy.js";
import type { SmsOutbox } from "./lib/sms/outbox.js";
import type { SmsSender } from "./lib/sms/types.js";
import type { EmailSender } from "./lib/email/types.js";
import { devRoutes } from "./modules/dev/routes.js";

const isOutbox = (sender: EmailSender): sender is Outbox => "messages" in sender;
const isSmsOutbox = (sender: SmsSender): sender is SmsOutbox => "messages" in sender;
import type { PushSender } from "./lib/push/types.js";
import { createS3Storage } from "./lib/storage/s3.js";
import type { PhotoStorage } from "./lib/storage/types.js";
import { uploadRoutes } from "./modules/uploads/routes.js";
import { authRoutes, meRoutes, passwordRoutes } from "./modules/auth/routes.js";
import { feedbackRoutes } from "./modules/feedback/routes.js";
import { choreRoutes } from "./modules/chores/routes.js";
import { instanceRoutes } from "./modules/instances/routes.js";
import { pairingPublicRoutes, pairingRoutes } from "./modules/pairing/routes.js";
import { reviewRoutes } from "./modules/reviews/routes.js";
import { notificationPublicRoutes, notificationRoutes } from "./modules/notifications/routes.js";
import { progressRoutes } from "./modules/progress/routes.js";
import { rewardRoutes } from "./modules/rewards/routes.js";
import { familyRoutes } from "./modules/families/routes.js";
import { inviteRoutes } from "./modules/invites/routes.js";
import { billingRoutes, billingWebhookRoutes } from "./modules/billing/routes.js";
import { textRoutes, textWebhookRoutes } from "./modules/texts/routes.js";
import { focusPublicRoutes, focusRoutes } from "./modules/focus/routes.js";
import { focusBillingWebhookRoutes } from "./modules/focus/billing/routes.js";
import { teamPublicRoutes, teamRoutes } from "./modules/team/routes.js";
import { oauthPublicRoutes, oauthRoutes } from "./modules/oauth/routes.js";
import { focusCanConnect } from "./modules/focus/mcp/connect.js";
import { focusMcpRoutes } from "./modules/focus/mcp/routes.js";

export interface BuildAppOptions {
  config: AppConfig;
  db: Db;
  now?: () => Date;
  /** Default: S3-compatible storage from config.storage. Tests pass an in-memory fake. */
  storage?: PhotoStorage;
  /** Default: Web Push (or nothing, without VAPID keys). Tests pass an in-memory fake. */
  push?: PushSender;
  /** Default: Stripe (or nothing for sale, without its settings). Tests pass an in-memory fake. */
  billing?: Billing;
  /** Default: Stripe for Focus (or nothing for sale). Tests pass an in-memory fake. */
  focusBilling?: FocusBilling;
  /** Default: Resend when a key is set, else the in-memory dev outbox. Tests pass an outbox. */
  email?: EmailSender;
  /** Default: Twilio (or the dev outbox, or unavailable). Tests pass an outbox. */
  sms?: SmsSender;
  /** Default: ntfy from NTFY_URL (or unavailable). Tests pass an outbox. */
  ntfy?: NtfySender;
  /** Default: Claude from ANTHROPIC_API_KEY (or unavailable). Tests pass a fake. */
  ai?: Ai;
}

/**
 * Everything services need, from the options (anything not given is built
 * from config). The server also uses this for its background jobs.
 */
export function createDeps(options: BuildAppOptions): Deps {
  const { config, db } = options;
  return {
    config,
    db,
    accessTokens: createAccessTokenService(config.jwtSecret, config.accessTokenTtlSeconds),
    storage: options.storage ?? createS3Storage(config.storage),
    push: options.push ?? createPushSender(config),
    billing: options.billing ?? createBilling(config),
    focusBilling: options.focusBilling ?? createFocusBilling(config),
    email: options.email ?? createEmailSender(config),
    sms: options.sms ?? createSmsSender(config),
    ntfy: options.ntfy ?? createNtfySender(config),
    ai: options.ai ?? createAi(config),
    now: options.now ?? (() => new Date()),
  };
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const { config, db } = options;
  const deps = createDeps(options);

  const app = Fastify({
    // Behind a hosting proxy, request.ip is the real client (rate limits, logs).
    // A hop count trusts that many proxies, nearest first.
    trustProxy:
      typeof config.trustProxy === "number"
        ? (
            (hops: number) => (_address: string, hop: number) =>
              hop < hops
          )(config.trustProxy)
        : config.trustProxy,
    logger: {
      level: config.logLevel,
      // Never write credentials to logs.
      redact: ["req.headers.authorization", "req.headers.cookie"],
    },
  }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.decorateRequest("userId", "");
  registerErrorHandling(app);

  // List methods explicitly: @fastify/cors allows only GET, HEAD, and POST by
  // default, which would block the web app's PATCH and DELETE requests.
  await app.register(cors, {
    origin: config.corsOrigins,
    methods: ["GET", "HEAD", "POST", "PATCH", "DELETE"],
    // The web app's refresh token is an httpOnly cookie (plugins/webSession.ts).
    // Safe because origins are an explicit list, never "*".
    credentials: true,
  });
  await app.register(cookie);
  if (config.rateLimitEnabled) {
    // global: false → only routes that set `config.rateLimit` are limited.
    // When the plugin isn't registered, those per-route settings are simply ignored.
    await app.register(rateLimit, { global: false, max: 100, timeWindow: "1 minute" });
  }

  // Liveness: the process is up and serving. No database, so a brief database
  // outage doesn't make the host restart a healthy machine.
  app.get(
    "/health/live",
    { schema: { response: { 200: z.object({ status: z.literal("ok") }) } } },
    async () => ({ status: "ok" as const }),
  );

  // What this server can do (the app hides the rest).
  app.get("/v1/features", { schema: { response: { 200: serverFeaturesSchema } } }, async () => ({
    email: deps.email.available,
    browserNotifications: deps.push.publicKey !== null,
    ntfy: deps.ntfy.available,
    texts: deps.sms.available,
    payments: deps.billing.configured,
    coach: deps.ai.available,
    focusPayments: deps.focusBilling.configured,
    // Claude reaches the connector from the internet: it needs a public https address.
    connector: config.apiUrl.startsWith("https://") || config.devTools,
  }));

  // Readiness: also checks the database.
  app.get(
    "/health",
    { schema: { response: { 200: z.object({ status: z.literal("ok") }) } } },
    async () => {
      await db.$queryRaw`SELECT 1`;
      return { status: "ok" as const };
    },
  );

  // Connecting AI apps (Claude): OAuth metadata, registration, authorize and
  // token at the root, and Focus's MCP endpoint (POST /mcp/focus).
  await app.register(oauthPublicRoutes, { deps });
  await app.register(focusMcpRoutes, { deps });

  await app.register(
    async (v1) => {
      await v1.register(authRoutes, { deps });
      await v1.register(meRoutes, { deps });
      await v1.register(passwordRoutes, { deps });
      await v1.register(feedbackRoutes, { deps });
      await v1.register(familyRoutes, { deps });
      await v1.register(inviteRoutes, { deps });
      await v1.register(pairingRoutes, { deps });
      await v1.register(pairingPublicRoutes, { deps });
      await v1.register(choreRoutes, { deps });
      await v1.register(instanceRoutes, { deps });
      await v1.register(reviewRoutes, { deps });
      await v1.register(uploadRoutes, { deps });
      await v1.register(rewardRoutes, { deps });
      await v1.register(progressRoutes, { deps });
      await v1.register(notificationRoutes, { deps });
      await v1.register(notificationPublicRoutes, { deps });
      await v1.register(billingRoutes, { deps });
      await v1.register(billingWebhookRoutes, { deps });
      await v1.register(textRoutes, { deps });
      await v1.register(textWebhookRoutes, { deps });
      // Trevana Team: its own routes and tables; only the account is shared.
      await v1.register(teamRoutes, { deps, prefix: "/team" });
      await v1.register(teamPublicRoutes, { deps, prefix: "/team" });
      // Trevana Focus: personal goals, also on the shared account.
      await v1.register(focusRoutes, { deps, prefix: "/focus" });
      await v1.register(focusPublicRoutes, { deps, prefix: "/focus" });
      await v1.register(focusBillingWebhookRoutes, { deps, prefix: "/focus" });
      // The consent screen and connected apps (each app's own "can connect" check).
      await v1.register(oauthRoutes, {
        deps,
        checks: { focus: focusCanConnect(deps) },
        prefix: "/oauth",
      });
      // Development only: read emails the outbox kept instead of sending.
      if (config.devTools && isOutbox(deps.email)) {
        await v1.register(devRoutes, {
          outbox: deps.email,
          ...(isSmsOutbox(deps.sms) && { texts: deps.sms }),
        });
      }
    },
    { prefix: "/v1" },
  );

  return app;
}
