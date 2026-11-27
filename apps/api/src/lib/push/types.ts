/**
 * Browser notifications (Web Push), behind an interface so jobs stay
 * testable: the real one is webpush.ts, tests use an in-memory fake
 * (test/fakePush.ts). Pushes are only ever sent from background jobs.
 */

/** Where to send: a browser's push subscription. */
export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushMessage {
  to: PushTarget;
  title: string;
  body: string;
  /** The app path to open when it's tapped, e.g. "/review" (see public/sw.js). */
  url: string;
  /** Notifications with the same tag replace each other (e.g. one digest a day). */
  tag?: string;
}

export interface PushResult {
  endpoint: string;
  ok: boolean;
  /** The subscription no longer exists (404/410): forget it. */
  gone: boolean;
}

export interface PushSender {
  /** The VAPID public key browsers subscribe with; null when push isn't set up. */
  readonly publicKey: string | null;
  send(messages: readonly PushMessage[]): Promise<PushResult[]>;
}
