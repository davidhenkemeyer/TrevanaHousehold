/**
 * Everything a service needs, passed explicitly so tests can swap any piece
 * (a test database, a controllable clock, in-memory photo storage).
 */
import type { AppConfig } from "./config.js";
import type { Ai } from "./lib/ai/types.js";
import type { Db } from "./db.js";
import type { AccessTokenService } from "./lib/accessTokens.js";
import type { FocusBilling } from "./lib/billing/focus.js";
import type { Billing } from "./lib/billing/types.js";
import type { EmailSender } from "./lib/email/types.js";
import type { PushSender } from "./lib/push/types.js";
import type { NtfySender } from "./lib/ntfy/ntfy.js";
import type { SmsSender } from "./lib/sms/types.js";
import type { PhotoStorage } from "./lib/storage/types.js";

export interface Deps {
  config: AppConfig;
  db: Db;
  accessTokens: AccessTokenService;
  storage: PhotoStorage;
  /** Push delivery; used only by background jobs. */
  push: PushSender;
  /** Selling Family's Pro (Stripe). */
  billing: Billing;
  /** Selling Trevana Focus's plans (Stripe; nothing for sale without its settings). */
  focusBilling: FocusBilling;
  /** Email delivery (Resend; the in-memory outbox in development and tests). */
  email: EmailSender;
  /** Text messages (Twilio; the in-memory outbox in development and tests). */
  sms: SmsSender;
  /** Notifications in the ntfy app (unavailable without NTFY_URL). */
  ntfy: NtfySender;
  /** The AI model (Focus's coach; unavailable without ANTHROPIC_API_KEY). */
  ai: Ai;
  /** The current time. Never call `new Date()` in services; use this. */
  now: () => Date;
}
