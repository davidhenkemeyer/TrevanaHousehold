/**
 * Sends email through Resend (https://resend.com/docs/api-reference/emails/send-email).
 * The sending domain (trevana.app) must be verified in Resend, with its SPF
 * and DKIM records in DNS; see docs/deploy.md.
 */
import type { EmailSender } from "./types.js";

const ENDPOINT = "https://api.resend.com/emails";
const TIMEOUT_MS = 10_000;

export function createResendEmail(options: {
  apiKey: string;
  /** e.g. "Trevana Family <hello@trevana.app>" */
  from: string;
  fetch?: typeof fetch;
}): EmailSender {
  const doFetch = options.fetch ?? fetch;
  return {
    available: true,
    async send(message) {
      const res = await doFetch(ENDPOINT, {
        method: "POST",
        headers: {
          authorization: `Bearer ${options.apiKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          from: options.from,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          html: message.html,
          ...(message.replyTo && { reply_to: message.replyTo }),
          ...(message.headers && { headers: message.headers }),
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) {
        // Resend answers { name, message } on errors. Never include the API key.
        const detail = await res.text().catch(() => "");
        throw new Error(`Resend refused the email (HTTP ${res.status}): ${detail.slice(0, 300)}`);
      }
    },
  };
}
