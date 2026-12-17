/**
 * The real email, push, text, and billing services for a configuration. The app, the server's
 * jobs, the standalone worker, and run-once jobs all build them here, so
 * they always agree.
 */
import type { AppConfig } from "../config.js";
import { createAnthropicAi } from "./ai/anthropic.js";
import { type Ai, unavailableAi } from "./ai/types.js";
import {
  type FocusBilling,
  createFocusStripeBilling,
  unconfiguredFocusBilling,
} from "./billing/focus.js";
import { createStripeBilling, unconfiguredBilling } from "./billing/stripe.js";
import type { Billing } from "./billing/types.js";
import { createOutbox } from "./email/outbox.js";
import { createResendEmail } from "./email/resend.js";
import type { EmailSender } from "./email/types.js";
import { type NtfySender, createNtfy, unavailableNtfy } from "./ntfy/ntfy.js";
import type { PushSender } from "./push/types.js";
import { createSmsOutbox } from "./sms/outbox.js";
import { createTwilioSms, unavailableSms } from "./sms/twilio.js";
import type { SmsSender } from "./sms/types.js";
import { createWebPush, disabledPush } from "./push/webpush.js";

/**
 * Resend when a key is set. Otherwise the in-memory outbox in development,
 * or no email at all (self-hosted without Resend: password sign-in still works).
 */
export function createEmailSender(config: Pick<AppConfig, "email" | "devTools">): EmailSender {
  const { resendApiKey, from } = config.email;
  if (resendApiKey) return createResendEmail({ apiKey: resendApiKey, from });
  return config.devTools ? createOutbox() : unavailableEmail;
}

const unavailableEmail: EmailSender = {
  available: false,
  send: () => Promise.reject(new Error("Email isn't set up on this server")),
};

/**
 * Twilio when it's set up. Otherwise texts aren't available, except in
 * development, where they go to the in-memory outbox (GET /v1/dev/texts).
 */
export function createSmsSender(config: Pick<AppConfig, "sms" | "devTools">): SmsSender {
  if (config.sms) return createTwilioSms(config.sms);
  return config.devTools ? createSmsOutbox() : unavailableSms;
}

/** ntfy when NTFY_URL is set; otherwise the option is hidden. */
export function createNtfySender(config: Pick<AppConfig, "ntfy">): NtfySender {
  return config.ntfy ? createNtfy(config.ntfy) : unavailableNtfy;
}

/** Web Push when VAPID keys are set; otherwise nothing is pushed. */
export function createPushSender(config: Pick<AppConfig, "push">): PushSender {
  return config.push ? createWebPush(config.push) : disabledPush;
}

/** Stripe when it's set up; otherwise nothing is for sale (trials still work). */
export function createBilling(config: Pick<AppConfig, "billing">): Billing {
  return config.billing ? createStripeBilling(config.billing) : unconfiguredBilling;
}

/** Stripe for Trevana Focus's plans when they're set up; otherwise nothing is for sale. */
export function createFocusBilling(config: Pick<AppConfig, "focusBilling">): FocusBilling {
  return config.focusBilling
    ? createFocusStripeBilling(config.focusBilling)
    : unconfiguredFocusBilling;
}

/** Claude when ANTHROPIC_API_KEY is set; otherwise Focus's coach is hidden. */
export function createAi(config: Pick<AppConfig, "ai">): Ai {
  return config.ai ? createAnthropicAi({ apiKey: config.ai.anthropicApiKey }) : unavailableAi;
}
