/**
 * The real email and push senders for a configuration. The app, the server's
 * jobs, the standalone worker, and run-once jobs all build them here, so
 * they always agree.
 */
import type { AppConfig } from "../config.js";
import { createOutbox } from "./email/outbox.js";
import { createResendEmail } from "./email/resend.js";
import type { EmailSender } from "./email/types.js";
import type { PushSender } from "./push/types.js";
import { createWebPush, disabledPush } from "./push/webpush.js";

/** Resend when a key is set; otherwise the in-memory outbox (loadConfig requires a key in production). */
export function createEmailSender(config: Pick<AppConfig, "email">): EmailSender {
  const { resendApiKey, from } = config.email;
  return resendApiKey ? createResendEmail({ apiKey: resendApiKey, from }) : createOutbox();
}

/** Web Push when VAPID keys are set; otherwise nothing is pushed. */
export function createPushSender(config: Pick<AppConfig, "push">): PushSender {
  return config.push ? createWebPush(config.push) : disabledPush;
}
