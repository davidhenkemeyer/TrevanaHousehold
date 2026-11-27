/**
 * Text messages, behind an interface so the API stays testable:
 *   - twilio.ts: the real sender (Twilio's REST API);
 *   - outbox.ts: an in-memory outbox, used in development (GET /v1/dev/texts)
 *     and in tests (`t.sms`).
 * Without Twilio settings in production, texts aren't available
 * (`available: false`) and the app says so.
 */
export interface SmsResult {
  ok: boolean;
  /** The carrier or Twilio says this number replied STOP: record it, never retry. */
  optedOut: boolean;
}

export interface SmsSender {
  /** Whether texts can be sent at all. */
  readonly available: boolean;
  /** `to` is E.164 (+15552345678). Never throws for a refused message; check `ok`. */
  send(to: string, body: string): Promise<SmsResult>;
}
