/**
 * Whether browser notifications can work on this device, and the words for
 * each case. Pure, so it's tested without a browser; push.ts gathers the
 * facts from the real one.
 *
 *   on             this browser is subscribed and allowed
 *   off            could be turned on (asks for permission on tap)
 *   blocked        the person (or the browser) said no; only browser settings can undo it
 *   needs-install  iPhone or iPad in a browser tab: Apple only allows notifications
 *                  for web apps added to the Home Screen (iOS 16.4+)
 *   unsupported    this browser has no Web Push
 *   unavailable    the server isn't set up for it (no keys), e.g. local development
 *   shared         a shared family device: it never gets anyone's notifications
 */
export type PushStatus =
  "on" | "off" | "blocked" | "needs-install" | "unsupported" | "unavailable" | "shared";

export interface PushEnv {
  /** Service worker + PushManager + Notification all exist. */
  supported: boolean;
  ios: boolean;
  /** Running as an installed (home-screen) app. */
  standalone: boolean;
  permission: "default" | "granted" | "denied";
  /** This browser has a push subscription. */
  subscribed: boolean;
  /** The server gave a public key. */
  serverReady: boolean;
  sharedDevice: boolean;
}

export function pushStatus(env: PushEnv): PushStatus {
  if (env.sharedDevice) return "shared";
  if (!env.serverReady) return "unavailable";
  if (env.ios && !env.standalone) return "needs-install";
  if (!env.supported) return "unsupported";
  if (env.permission === "denied") return "blocked";
  return env.subscribed && env.permission === "granted" ? "on" : "off";
}

export const PUSH_HINTS: Record<PushStatus, string> = {
  on: "This device shows a notification when something needs you.",
  off: "Get a notification on this device when something needs you.",
  blocked:
    "Notifications are blocked for Trevana in this browser. Allow them in the browser's site settings, then come back.",
  "needs-install":
    'On iPhone and iPad, add Trevana to your Home Screen first (Share, then "Add to Home Screen"), then turn this on in the app.',
  unsupported: "This browser can't show notifications. Your daily email still arrives.",
  unavailable: "Notifications aren't set up on this server yet.",
  shared: "This is a shared family device, so it doesn't get anyone's notifications.",
};

/** Whether the switch can be flipped in this state. */
export const canToggle = (status: PushStatus) => status === "on" || status === "off";

/** A VAPID public key (base64url) as the bytes PushManager.subscribe wants. */
export function urlBase64ToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const padded = base64Url + "=".repeat((4 - (base64Url.length % 4)) % 4);
  const binary = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
