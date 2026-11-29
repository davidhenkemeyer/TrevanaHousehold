/**
 * An in-memory email sender: keeps the most recent messages instead of
 * sending them. Development uses it when no Resend key is set (the dev
 * outbox route shows the messages); tests use it as `t.email`.
 */
import type { EmailMessage, EmailSender } from "./types.js";

export interface SentEmail extends EmailMessage {
  sentAt: string;
}

export interface Outbox extends EmailSender {
  /** Oldest first, at most `limit` messages. */
  readonly messages: SentEmail[];
  /** Makes the next sends fail (tests of a provider outage). */
  failing: boolean;
  clear(): void;
}

export function createOutbox(options: { limit?: number; now?: () => Date } = {}): Outbox {
  const limit = options.limit ?? 200;
  const now = options.now ?? (() => new Date());
  const messages: SentEmail[] = [];
  const outbox: Outbox = {
    available: true,
    messages,
    failing: false,
    send(message) {
      if (outbox.failing) return Promise.reject(new Error("Email provider unavailable"));
      messages.push({ ...message, sentAt: now().toISOString() });
      if (messages.length > limit) messages.splice(0, messages.length - limit);
      return Promise.resolve();
    },
    clear() {
      messages.length = 0;
    },
  };
  return outbox;
}

/** The one-tap link (https://…/go/<token>) in an email's text, if any. */
export function linkIn(message: Pick<EmailMessage, "text">): string | null {
  return /https?:\/\/\S+\/go\/[A-Za-z0-9_-]+/.exec(message.text)?.[0] ?? null;
}
