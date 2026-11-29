/**
 * Notifications through ntfy (https://ntfy.sh, or a self-hosted ntfy
 * server): a person subscribes to their own random topic in the ntfy app,
 * and the jobs publish their digest and alerts there.
 *
 * Topics on a public ntfy server can be read by anyone who knows the name,
 * so topics are long and random, and messages link to plain app pages, never
 * to one-tap sign-in links.
 */
export interface NtfyMessage {
  topic: string;
  title: string;
  body: string;
  /** Opened when the notification is tapped (an app page). */
  click: string;
  /** ntfy priority, 1 (min) to 5 (max); 3 is the default. */
  priority?: 1 | 2 | 3 | 4 | 5;
}

export interface NtfySender {
  /** Whether an ntfy server is set. */
  readonly available: boolean;
  /** The server's address, for subscribe links; null when unavailable. */
  readonly server: string | null;
  /** Publishes one message. Never throws; false when the server refused or was unreachable. */
  send(message: NtfyMessage): Promise<boolean>;
}

export function createNtfy(
  config: { url: string; token?: string },
  doFetch: typeof fetch = fetch,
): NtfySender {
  return {
    available: true,
    server: config.url,
    async send(message) {
      try {
        const res = await doFetch(config.url, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(config.token && { authorization: `Bearer ${config.token}` }),
          },
          // ntfy's JSON publishing: the topic goes in the body.
          body: JSON.stringify({
            topic: message.topic,
            title: message.title,
            message: message.body,
            click: message.click,
            priority: message.priority ?? 3,
            tags: ["broom"],
          }),
          signal: AbortSignal.timeout(10_000),
        });
        return res.ok;
      } catch {
        return false;
      }
    },
  };
}

export const unavailableNtfy: NtfySender = {
  available: false,
  server: null,
  send: () => Promise.resolve(false),
};

/** In-memory ntfy for tests: records what would have been published. */
export interface NtfyOutbox extends NtfySender {
  readonly messages: NtfyMessage[];
  clear(): void;
}

export function createNtfyOutbox(server = "https://ntfy.test"): NtfyOutbox {
  const messages: NtfyMessage[] = [];
  return {
    available: true,
    server,
    messages,
    send(message) {
      messages.push(message);
      return Promise.resolve(true);
    },
    clear() {
      messages.length = 0;
    },
  };
}
