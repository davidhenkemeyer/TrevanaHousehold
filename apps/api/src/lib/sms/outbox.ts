/**
 * An in-memory text sender: keeps recent texts instead of sending them.
 * Development uses it when Twilio isn't set up (GET /v1/dev/texts shows
 * them); tests use it as `t.sms`.
 */
import type { SmsSender } from "./types.js";

export interface SentText {
  to: string;
  body: string;
  sentAt: string;
}

export interface SmsOutbox extends SmsSender {
  /** Oldest first. */
  readonly messages: SentText[];
  /** Numbers that act as if they replied STOP (Twilio error 21610). */
  optedOut: Set<string>;
  clear(): void;
}

export function createSmsOutbox(options: { now?: () => Date; limit?: number } = {}): SmsOutbox {
  const now = options.now ?? (() => new Date());
  const limit = options.limit ?? 200;
  const messages: SentText[] = [];
  const optedOut = new Set<string>();
  return {
    available: true,
    messages,
    optedOut,
    send(to, body) {
      if (optedOut.has(to)) return Promise.resolve({ ok: false, optedOut: true });
      messages.push({ to, body, sentAt: now().toISOString() });
      if (messages.length > limit) messages.splice(0, messages.length - limit);
      return Promise.resolve({ ok: true, optedOut: false });
    },
    clear() {
      messages.length = 0;
      optedOut.clear();
    },
  };
}

/** The 6-digit code in a text, if any. */
export const codeIn = (body: string): string | null => /\b(\d{6})\b/.exec(body)?.[1] ?? null;
