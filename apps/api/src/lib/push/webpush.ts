/**
 * Sends browser notifications with the Web Push protocol (the `web-push`
 * package): each message is encrypted for its browser and signed with the
 * server's VAPID keys, then posted to the browser's push service.
 *
 * Keys: `pnpm --filter @trevana/api push:keys` prints a pair. The public key
 * is given to browsers (GET /v1/push/public-key); changing the pair cuts off
 * every existing subscription, so keep it stable.
 */
import webpush from "web-push";
import type { PushMessage, PushResult, PushSender } from "./types.js";

/** How long a push service keeps trying to deliver to an offline browser. */
const TTL_SECONDS = 12 * 60 * 60;
/** Pushes sent at once (each is one HTTPS request to a push service). */
const BATCH = 20;

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  /** "mailto:..." or an https URL, so push services can reach the sender. */
  subject: string;
}

export function createWebPush(vapid: VapidConfig): PushSender {
  const options = {
    vapidDetails: vapid,
    TTL: TTL_SECONDS,
    timeout: 10_000,
  };

  async function sendOne(message: PushMessage): Promise<PushResult> {
    const payload = JSON.stringify({
      title: message.title,
      body: message.body,
      url: message.url,
      ...(message.tag && { tag: message.tag }),
    });
    const subscription = {
      endpoint: message.to.endpoint,
      keys: { p256dh: message.to.p256dh, auth: message.to.auth },
    };
    try {
      await webpush.sendNotification(subscription, payload, {
        ...options,
        ...(message.tag && { topic: topicFor(message.tag) }),
      });
      return { endpoint: message.to.endpoint, ok: true, gone: false };
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      return { endpoint: message.to.endpoint, ok: false, gone: status === 404 || status === 410 };
    }
  }

  return {
    publicKey: vapid.publicKey,
    async send(messages) {
      const results: PushResult[] = [];
      for (let i = 0; i < messages.length; i += BATCH) {
        results.push(...(await Promise.all(messages.slice(i, i + BATCH).map(sendOne))));
      }
      return results;
    },
  };
}

/** Push services allow a topic of up to 32 URL-safe characters. */
function topicFor(tag: string): string {
  return tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || "trevana";
}

/** When no VAPID keys are set (development): nothing is sent, and browsers can't subscribe. */
export const disabledPush: PushSender = {
  publicKey: null,
  send: (messages) =>
    Promise.resolve(messages.map((m) => ({ endpoint: m.to.endpoint, ok: false, gone: false }))),
};
