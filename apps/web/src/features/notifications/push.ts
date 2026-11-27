/**
 * Browser push (Web Push). Not wired up yet: until it is, notifications are
 * in the app's inbox (and the daily email). Same interface as the real one.
 */
import type { Api } from "../../api/endpoints";

export function registerForPush(_api: Api): Promise<boolean> {
  return Promise.resolve(false);
}

export function unregisterPush(_api: Api): Promise<void> {
  return Promise.resolve();
}

export function onNotificationTap(_onOpen: (data: Record<string, unknown>) => void): () => void {
  return () => undefined;
}
