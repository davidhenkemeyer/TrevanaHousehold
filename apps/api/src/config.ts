/**
 * Runtime configuration, read once from environment variables and validated.
 * The server refuses to start with a missing or weak setting.
 */
import { networkInterfaces } from "node:os";
import type { FocusPriceIds } from "@trevana/focus-domain";
import { z } from "zod";

/** Trevana Focus's Stripe settings: all of them, or none. */
const FOCUS_STRIPE_VARS = [
  "STRIPE_FOCUS_WEBHOOK_SECRET",
  "STRIPE_FOCUS_PORTAL_CONFIG",
  "STRIPE_FOCUS_PRICE_BASIC_MONTHLY",
  "STRIPE_FOCUS_PRICE_BASIC_YEARLY",
  "STRIPE_FOCUS_PRICE_SILVER_MONTHLY",
  "STRIPE_FOCUS_PRICE_SILVER_YEARLY",
  "STRIPE_FOCUS_PRICE_GOLD_MONTHLY",
  "STRIPE_FOCUS_PRICE_GOLD_YEARLY",
] as const;

const envSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  // 0.0.0.0 so phones on the same Wi-Fi can reach a dev server (Expo Go).
  HOST: z.string().default("0.0.0.0"),
  CORS_ORIGINS: z.string().default(""),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  // Run scheduled jobs in this process. Set "false" when a separate worker (src/worker.ts) runs them.
  RUN_JOBS: z.enum(["true", "false"]).default("true"),
  NODE_ENV: z.string().default("development"),
  // Running on your own machine (deploy/selfhost): in production, Stripe, Resend,
  // and Web Push keys become optional, and the photo bucket is created on start.
  SELF_HOSTED: z.enum(["true", "false"]).default("false"),
  // Photo storage (S3 or S3-compatible; RustFS from docker-compose locally).
  S3_ENDPOINT: z.url().default("http://localhost:9000"),
  // The address apps use for uploads and photos. Unset in development: this
  // computer's LAN address, so phones on the same Wi-Fi can reach local storage.
  S3_PUBLIC_URL: z.url().optional(),
  S3_BUCKET: z.string().min(3).default("trevana-photos"),
  S3_REGION: z.string().default("us-east-1"),
  S3_ACCESS_KEY: z.string().default("chores"),
  S3_SECRET_KEY: z.string().default("chores-dev-secret"),
  // Behind a hosting proxy (Fly, Railway, Render): trust X-Forwarded-For so rate
  // limits and logs see the real client. "true", "false", or a hop count.
  TRUST_PROXY: z.string().default("false"),
  // The web sign-in cookie is Secure (https only) unless this is "false".
  // Defaults to true in production and false in development (http://localhost).
  COOKIE_SECURE: z.enum(["true", "false"]).optional(),
  // Stripe (selling Pro): the secret key, the webhook's signing secret, and the
  // two Price ids (monthly, yearly). Required in production; in development,
  // without them nothing is for sale (trials still work).
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PRICE_MONTHLY: z.string().optional(),
  STRIPE_PRICE_YEARLY: z.string().optional(),
  // Family's billing-portal configuration (from `stripe:setup`). Optional:
  // unset, the portal uses the account's default one.
  STRIPE_PORTAL_CONFIG: z.string().optional(),
  // Selling Trevana Focus's plans, with the same STRIPE_SECRET_KEY: its own
  // webhook endpoint's signing secret, its billing-portal configuration
  // (`pnpm stripe:setup` makes all of these), and its six Price ids. Optional: all or none.
  STRIPE_FOCUS_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_FOCUS_PORTAL_CONFIG: z.string().optional(),
  STRIPE_FOCUS_PRICE_BASIC_MONTHLY: z.string().optional(),
  STRIPE_FOCUS_PRICE_BASIC_YEARLY: z.string().optional(),
  STRIPE_FOCUS_PRICE_SILVER_MONTHLY: z.string().optional(),
  STRIPE_FOCUS_PRICE_SILVER_YEARLY: z.string().optional(),
  STRIPE_FOCUS_PRICE_GOLD_MONTHLY: z.string().optional(),
  STRIPE_FOCUS_PRICE_GOLD_YEARLY: z.string().optional(),
  // The web app's address; one-tap links in emails and texts point here.
  APP_URL: z.url().default("http://localhost:8081"),
  // The Trevana Team web app's address (invites and Team links point here).
  // Defaults to APP_URL's host with "team." in front (port 8082 on localhost).
  TEAM_APP_URL: z.url().optional(),
  // The Trevana Focus web app's address (Focus links point here).
  // Defaults to APP_URL's host with "focus." in front (port 8083 on localhost).
  FOCUS_APP_URL: z.url().optional(),
  // Email (Resend). Without a key, development keeps emails in the dev outbox
  // (GET /v1/dev/outbox); production requires one.
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("Trevana Family <hello@trevana.app>"),
  /** Where app feedback (Me > Send feedback) is emailed. */
  FEEDBACK_TO: z.email().default("hello@trevana.app"),
  // The owner's usage report: who gets the daily summary (accounts, active
  // people, each app). Unset: no report (a self-hosted server never emails us).
  USAGE_REPORT_TO: z.email().optional(),
  // With USAGE_REPORT_TO set: also email it once an hour when new accounts were made.
  SIGNUP_ALERTS: z.enum(["true", "false"]).default("false"),
  // The API's own public address: the one-click unsubscribe link in emails points here.
  API_URL: z.url().default("http://localhost:3000"),
  // Browser notifications (Web Push). Generate a pair with `pnpm --filter @trevana/api push:keys`.
  // Unset in development: browsers can't subscribe and nothing is pushed. Required in production.
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default("mailto:hello@trevana.app"),
  // Daily texts (Pro) through Twilio. All three, or none: without them, texts
  // aren't available (development keeps texts in the dev outbox instead).
  // TWILIO_FROM is the sending number (+1...) or a Messaging Service SID (MG...).
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_FROM: z.string().optional(),
  // Notifications in the ntfy app: the ntfy server (https://ntfy.sh, or your
  // own) and, for a server that needs it, an access token to publish with.
  // Optional; unset hides ntfy in the app.
  NTFY_URL: z.url().optional(),
  NTFY_TOKEN: z.string().optional(),
  // Trevana Focus's AI coach (Claude, through the Anthropic API). Optional;
  // unset hides the coach, and Focus works with its examples and forms.
  ANTHROPIC_API_KEY: z.string().optional(),
  // Where AI apps that connect to Focus (its MCP connector, modules/oauth) may
  // send people back after they allow it: comma-separated exact https URLs.
  // Loopback (http://localhost or 127.0.0.1, any port: Claude Code) is always allowed.
  MCP_REDIRECT_URIS: z
    .string()
    .default("https://claude.ai/api/mcp/auth_callback,https://claude.com/api/mcp/auth_callback"),
  // Error tracking (Sentry). Optional; unset sends nothing anywhere.
  SENTRY_DSN: z.url().optional(),
});

export interface StorageConfig {
  /** Where the API reaches storage. */
  endpoint: string;
  /** Where apps reach storage; signed URLs and upload forms use this host. */
  publicUrl: string;
  bucket: string;
  region: string;
  accessKey: string;
  secretKey: string;
  /** Create the bucket on startup if missing, and allow browser uploads (development only). */
  createBucket: boolean;
  /** Web origins allowed to upload and view photos from a browser (the bucket's CORS rule). */
  corsOrigins: string[];
}

export interface AppConfig {
  databaseUrl: string;
  jwtSecret: string;
  port: number;
  host: string;
  corsOrigins: string[];
  logLevel: z.infer<typeof envSchema>["LOG_LEVEL"];
  /** Per-route rate limits on auth endpoints. Tests turn this off. */
  rateLimitEnabled: boolean;
  /** Whether server.ts starts the background jobs (see src/jobs). */
  runJobs: boolean;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  inviteTtlDays: number;
  storage: StorageConfig;
  /** Fastify's trustProxy: false, true, or the number of proxy hops. */
  trustProxy: boolean | number;
  /** Whether the web refresh-token cookie is marked Secure. */
  cookieSecure: boolean;
  /** Proof photos are deleted this many days after the submission was reviewed. */
  photoRetentionDays: number;
  /** Stripe settings; unset means nothing is for sale. */
  billing?: {
    secretKey: string;
    webhookSecret: string;
    priceMonthly: string;
    priceYearly: string;
    /** The billing-portal configuration (bpc_...); unset, the account's default. */
    portalConfiguration?: string;
  };
  /** Stripe settings for Trevana Focus's plans; unset means Focus has nothing for sale. */
  focusBilling?: {
    secretKey: string;
    webhookSecret: string;
    portalConfiguration: string;
    prices: FocusPriceIds;
  };
  /** The web app's address, without a trailing slash (links point here). */
  appUrl: string;
  /** The Trevana Team web app's address, without a trailing slash. */
  teamAppUrl: string;
  /** The Trevana Focus web app's address, without a trailing slash. */
  focusAppUrl: string;
  email: {
    from: string;
    /** Where app feedback is emailed. */
    feedbackTo: string;
    /** Unset: emails go to the in-memory dev outbox (never in production). */
    resendApiKey?: string;
  };
  /** The owner's usage emails; unset means none are sent. */
  usage?: { reportTo: string; signupAlerts: boolean };
  /** The API's public address, without a trailing slash. */
  apiUrl: string;
  /** Web Push keys; unset means browser notifications aren't set up. */
  push?: { publicKey: string; privateKey: string; subject: string };
  /** Twilio settings; unset means texts aren't available. */
  sms?: { accountSid: string; authToken: string; from: string };
  /** The ntfy server (no trailing slash) and optional publish token; unset hides ntfy. */
  ntfy?: { url: string; token?: string };
  /** The AI model's key; unset means Focus's coach isn't available. */
  ai?: { anthropicApiKey: string };
  /** Where connected AI apps (Claude) may be sent back after consent (besides loopback). */
  oauthRedirectUris: string[];
  /** Sentry DSN; unset means errors are only logged. */
  sentryDsn?: string;
  /** "production" or "development" (for error reports). */
  environment: string;
  /** Running on your own machine (deploy/selfhost); some services are optional. */
  selfHosted: boolean;
  /** Development helpers such as GET /v1/dev/outbox. Never on in production. */
  devTools: boolean;
}

/**
 * How likely an IPv4 address is to be the home Wi-Fi/LAN address a phone
 * can reach: 192.168.x first, then 10.x, then 172.16–31.x (often a virtual
 * machine adapter on Windows). 0 = don't use (e.g. VPN ranges like 100.64/10).
 */
export function lanRank(address: string): number {
  const [a = 0, b = 0] = address.split(".").map(Number);
  if (a === 192 && b === 168) return 3;
  if (a === 10) return 2;
  if (a === 172 && b >= 16 && b <= 31) return 1;
  return 0;
}

/**
 * Development default for S3_PUBLIC_URL: the storage endpoint with
 * "localhost" swapped for this computer's LAN address, when it has one.
 */
function lanStorageUrl(endpoint: string): string {
  const url = new URL(endpoint);
  if (url.hostname !== "localhost" && url.hostname !== "127.0.0.1") return endpoint;
  const [lan] = Object.values(networkInterfaces())
    .flat()
    .flatMap((i) => (i && i.family === "IPv4" && !i.internal ? [i.address] : []))
    .filter((address) => lanRank(address) > 0)
    .sort((x, y) => lanRank(y) - lanRank(x));
  if (lan === undefined) return endpoint;
  url.hostname = lan;
  return url.toString().replace(/\/$/, "");
}

/** Development defaults that must never reach production. */
const DEV_JWT_SECRET = "dev-only-secret-change-me-0123456789abcdef";
const DEV_S3_SECRET = "chores-dev-secret";

/** Settings that are fine in development but unsafe or broken in production. */
/** Trevana Team's address from Family's: team.<host>, or port 8082 on localhost. */
export function teamUrlFrom(appUrl: string): string {
  return siblingUrl(appUrl, "team", "8082");
}

/** Trevana Focus's address from Family's: focus.<host>, or port 8083 on localhost. */
export function focusUrlFrom(appUrl: string): string {
  return siblingUrl(appUrl, "focus", "8083");
}

function siblingUrl(appUrl: string, subdomain: string, localPort: string): string {
  const url = new URL(appUrl);
  if (url.hostname === "localhost" || url.hostname === "127.0.0.1") url.port = localPort;
  else url.hostname = `${subdomain}.${url.hostname}`;
  return url.origin;
}

function productionProblems(e: z.infer<typeof envSchema>, corsOrigins: string[]): string[] {
  const problems: string[] = [];
  const selfHosted = e.SELF_HOSTED === "true";
  if (e.JWT_SECRET === DEV_JWT_SECRET) {
    problems.push("  JWT_SECRET: set a real secret in production (not the example value)");
  }
  if (e.S3_SECRET_KEY === DEV_S3_SECRET) {
    problems.push("  S3_SECRET_KEY: set a real key in production");
  }
  if (corsOrigins.length === 0) {
    problems.push("  CORS_ORIGINS: list the web app's origin (e.g. https://app.example.com)");
  }
  if (corsOrigins.some((o) => o === "*" || !o.startsWith("https://"))) {
    problems.push("  CORS_ORIGINS: every origin must be an explicit https:// address");
  }
  if (!e.S3_PUBLIC_URL) {
    problems.push("  S3_PUBLIC_URL: set the https address apps use to reach photo storage");
  } else if (!e.S3_PUBLIC_URL.startsWith("https://")) {
    problems.push("  S3_PUBLIC_URL: must be https in production");
  }
  for (const name of [
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "STRIPE_PRICE_MONTHLY",
    "STRIPE_PRICE_YEARLY",
  ] as const) {
    if (!selfHosted && !e[name]) {
      problems.push(`  ${name}: set it from the Stripe dashboard (selling Pro)`);
    }
  }
  const focusStripe = FOCUS_STRIPE_VARS.filter((name) => e[name]).length;
  if (focusStripe > 0 && focusStripe < FOCUS_STRIPE_VARS.length) {
    problems.push(`  ${FOCUS_STRIPE_VARS.join(", ")}: set all of them, or none`);
  }
  if (e.STRIPE_SECRET_KEY?.startsWith("sk_test_")) {
    problems.push("  STRIPE_SECRET_KEY: use the live key in production, not a test key");
  }
  if (!e.APP_URL.startsWith("https://")) {
    problems.push("  APP_URL: set the web app's https address (e.g. https://trevana.app)");
  }
  if (!e.API_URL.startsWith("https://")) {
    problems.push("  API_URL: set the API's https address (e.g. https://api.trevana.app)");
  }
  if (!selfHosted && (!e.VAPID_PUBLIC_KEY || !e.VAPID_PRIVATE_KEY)) {
    problems.push("  VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY: set the Web Push keys (pnpm push:keys)");
  }
  const twilio = [e.TWILIO_ACCOUNT_SID, e.TWILIO_AUTH_TOKEN, e.TWILIO_FROM].filter(Boolean).length;
  if (twilio > 0 && twilio < 3) {
    problems.push("  TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM: set all three, or none");
  }
  if (!selfHosted && !e.RESEND_API_KEY) {
    problems.push("  RESEND_API_KEY: set Resend's API key (sign-in links and daily emails)");
  }
  return problems;
}

function focusBillingConfig(e: z.infer<typeof envSchema>): Pick<AppConfig, "focusBilling"> {
  if (!e.STRIPE_SECRET_KEY || FOCUS_STRIPE_VARS.some((name) => !e[name])) return {};
  const v = (name: (typeof FOCUS_STRIPE_VARS)[number]) => e[name] as string;
  return {
    focusBilling: {
      secretKey: e.STRIPE_SECRET_KEY,
      webhookSecret: v("STRIPE_FOCUS_WEBHOOK_SECRET"),
      portalConfiguration: v("STRIPE_FOCUS_PORTAL_CONFIG"),
      prices: {
        BASIC: {
          month: v("STRIPE_FOCUS_PRICE_BASIC_MONTHLY"),
          year: v("STRIPE_FOCUS_PRICE_BASIC_YEARLY"),
        },
        SILVER: {
          month: v("STRIPE_FOCUS_PRICE_SILVER_MONTHLY"),
          year: v("STRIPE_FOCUS_PRICE_SILVER_YEARLY"),
        },
        GOLD: {
          month: v("STRIPE_FOCUS_PRICE_GOLD_MONTHLY"),
          year: v("STRIPE_FOCUS_PRICE_GOLD_YEARLY"),
        },
      },
    },
  };
}

function parseTrustProxy(value: string): boolean | number {
  if (value === "true") return true;
  const hops = Number(value);
  return Number.isInteger(hops) && hops > 0 ? hops : false;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${problems.join("\n")}`);
  }
  const e = parsed.data;
  const production = e.NODE_ENV === "production";
  const corsOrigins = e.CORS_ORIGINS.split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  if (production) {
    const problems = productionProblems(e, corsOrigins);
    if (problems.length > 0) {
      throw new Error(`Invalid environment configuration:\n${problems.join("\n")}`);
    }
  }
  return {
    databaseUrl: e.DATABASE_URL,
    jwtSecret: e.JWT_SECRET,
    port: e.PORT,
    host: e.HOST,
    corsOrigins,
    logLevel: e.LOG_LEVEL,
    rateLimitEnabled: true,
    runJobs: e.RUN_JOBS === "true",
    accessTokenTtlSeconds: 15 * 60,
    // Long, because kids stay signed in on family tablets. Rotation limits the damage of a leak.
    refreshTokenTtlDays: 60,
    inviteTtlDays: 7,
    storage: {
      endpoint: e.S3_ENDPOINT,
      publicUrl: e.S3_PUBLIC_URL ?? (production ? e.S3_ENDPOINT : lanStorageUrl(e.S3_ENDPOINT)),
      bucket: e.S3_BUCKET,
      region: e.S3_REGION,
      accessKey: e.S3_ACCESS_KEY,
      secretKey: e.S3_SECRET_KEY,
      createBucket: !production || e.SELF_HOSTED === "true",
      corsOrigins,
    },
    trustProxy: parseTrustProxy(e.TRUST_PROXY),
    cookieSecure: e.COOKIE_SECURE ? e.COOKIE_SECURE === "true" : production,
    photoRetentionDays: 90,
    ...(e.STRIPE_SECRET_KEY &&
      e.STRIPE_WEBHOOK_SECRET &&
      e.STRIPE_PRICE_MONTHLY &&
      e.STRIPE_PRICE_YEARLY && {
        billing: {
          secretKey: e.STRIPE_SECRET_KEY,
          webhookSecret: e.STRIPE_WEBHOOK_SECRET,
          priceMonthly: e.STRIPE_PRICE_MONTHLY,
          priceYearly: e.STRIPE_PRICE_YEARLY,
          ...(e.STRIPE_PORTAL_CONFIG && { portalConfiguration: e.STRIPE_PORTAL_CONFIG }),
        },
      }),
    ...focusBillingConfig(e),
    appUrl: e.APP_URL.replace(/\/+$/, ""),
    teamAppUrl: (e.TEAM_APP_URL ?? teamUrlFrom(e.APP_URL)).replace(/\/+$/, ""),
    focusAppUrl: (e.FOCUS_APP_URL ?? focusUrlFrom(e.APP_URL)).replace(/\/+$/, ""),
    email: {
      from: e.EMAIL_FROM,
      feedbackTo: e.FEEDBACK_TO,
      ...(e.RESEND_API_KEY && { resendApiKey: e.RESEND_API_KEY }),
    },
    apiUrl: e.API_URL.replace(/\/+$/, ""),
    ...(e.USAGE_REPORT_TO && {
      usage: { reportTo: e.USAGE_REPORT_TO, signupAlerts: e.SIGNUP_ALERTS === "true" },
    }),
    ...(e.VAPID_PUBLIC_KEY &&
      e.VAPID_PRIVATE_KEY && {
        push: {
          publicKey: e.VAPID_PUBLIC_KEY,
          privateKey: e.VAPID_PRIVATE_KEY,
          subject: e.VAPID_SUBJECT,
        },
      }),
    ...(e.TWILIO_ACCOUNT_SID &&
      e.TWILIO_AUTH_TOKEN &&
      e.TWILIO_FROM && {
        sms: {
          accountSid: e.TWILIO_ACCOUNT_SID,
          authToken: e.TWILIO_AUTH_TOKEN,
          from: e.TWILIO_FROM,
        },
      }),
    ...(e.NTFY_URL && {
      ntfy: {
        url: e.NTFY_URL.replace(/\/+$/, ""),
        ...(e.NTFY_TOKEN && { token: e.NTFY_TOKEN }),
      },
    }),
    ...(e.ANTHROPIC_API_KEY && { ai: { anthropicApiKey: e.ANTHROPIC_API_KEY } }),
    oauthRedirectUris: e.MCP_REDIRECT_URIS.split(",")
      .map((uri) => uri.trim())
      .filter(Boolean),
    ...(e.SENTRY_DSN && { sentryDsn: e.SENTRY_DSN }),
    environment: e.NODE_ENV,
    selfHosted: e.SELF_HOSTED === "true",
    devTools: !production,
  };
}
