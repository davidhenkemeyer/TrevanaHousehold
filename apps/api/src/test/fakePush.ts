/** In-memory PushSender for tests: records what would have been sent. */
import type { PushMessage, PushSender } from "../lib/push/types.js";

export interface FakePush extends PushSender {
  sent: PushMessage[];
  /** Endpoints the push service reports as gone (404/410). */
  gone: Set<string>;
}

export const FAKE_PUSH_PUBLIC_KEY = "BFakeVapidPublicKeyForTests0123456789";

export function createFakePush(): FakePush {
  const sent: PushMessage[] = [];
  const gone = new Set<string>();
  return {
    publicKey: FAKE_PUSH_PUBLIC_KEY,
    sent,
    gone,
    send(messages) {
      return Promise.resolve(
        messages.map((m) => {
          if (gone.has(m.to.endpoint)) return { endpoint: m.to.endpoint, ok: false, gone: true };
          sent.push(m);
          return { endpoint: m.to.endpoint, ok: true, gone: false };
        }),
      );
    },
  };
}
