/**
 * Email delivery, behind an interface so the API stays testable:
 *   - resend.ts: the real sender (Resend's HTTP API), used in production;
 *   - outbox.ts: an in-memory outbox, used in development (with the dev
 *     outbox route, so end-to-end tests can follow emailed links) and tests.
 */
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Extra headers, e.g. List-Unsubscribe on the daily digest. */
  headers?: Record<string, string>;
}

export interface EmailSender {
  /** Sends one email. Throws when the provider refuses it or can't be reached. */
  send(message: EmailMessage): Promise<void>;
}
