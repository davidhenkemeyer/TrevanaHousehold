/**
 * Browser notifications (Web Push) for this device.
 *
 *   readPushStatus    what the settings switch shows (see pushSupport.ts)
 *   enablePush        asks for permission (call it from a tap: browsers only
 *                     allow the prompt then) and subscribes this browser
 *   registerForPush   quietly re-attaches an existing subscription to whoever
 *                     is signed in now (after a sign-in or a switch)
 *   unregisterPush    unsubscribes this browser (shared device, sign-out)
 *
 * The service worker (public/sw.js) shows the notifications and opens the
 * right screen on a tap. It's registered only in production builds, so in
 * development this reports "unsupported".
 */
import type { Api } from "../../api/endpoints";
import { UserFacingError } from "../../components/Screen";
import { isIos } from "../pwa/install";
import { isStandalone } from "../pwa/pwa";
import { type PushStatus, pushStatus, urlBase64ToUint8Array } from "./pushSupport";

const supported = () =>
  typeof window !== "undefined" &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;

/** The service worker's registration, if there is one (never waits forever). */
async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!supported()) return null;
  return (await navigator.serviceWorker.getRegistration("/")) ?? null;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await registration();
  return reg ? reg.pushManager.getSubscription() : null;
}

/** The subscription as the API wants it. */
function toBody(sub: PushSubscription) {
  const json = sub.toJSON();
  return {
    endpoint: sub.endpoint,
    keys: { p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" },
  };
}

export async function readPushStatus(api: Api, sharedDevice: boolean): Promise<PushStatus> {
  const publicKey = await api
    .pushPublicKey()
    .then((r) => r.publicKey)
    .catch(() => null);
  const ok = supported() && (await registration()) !== null;
  return pushStatus({
    supported: ok,
    ios: isIos({
      userAgent: typeof navigator === "undefined" ? "" : navigator.userAgent,
      maxTouchPoints: typeof navigator === "undefined" ? 0 : navigator.maxTouchPoints,
    }),
    standalone: isStandalone(),
    permission: ok ? Notification.permission : "default",
    subscribed: ok && (await currentSubscription()) !== null,
    serverReady: publicKey !== null,
    sharedDevice,
  });
}

/** Turns notifications on for this browser. Call from a tap. */
export async function enablePush(api: Api): Promise<PushStatus> {
  const { publicKey } = await api.pushPublicKey();
  if (!publicKey) return "unavailable";
  const reg = await registration();
  if (!reg) return "unsupported";
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "blocked" : "off";
  let sub: PushSubscription;
  try {
    sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      }));
  } catch {
    // Chromium browsers refuse push in private windows, with no way to detect
    // it first; some browsers refuse for other reasons. Say so plainly.
    throw new UserFacingError(
      "This browser won't allow notifications here (private windows never do). Your daily email still arrives.",
    );
  }
  await api.savePushSubscription(toBody(sub));
  return "on";
}

/**
 * Keeps an existing subscription attached to whoever is signed in. Never
 * prompts: it does nothing unless notifications were already turned on here.
 */
export async function registerForPush(api: Api): Promise<boolean> {
  if (!supported() || Notification.permission !== "granted") return false;
  const sub = await currentSubscription();
  if (!sub) return false;
  await api.savePushSubscription(toBody(sub));
  return true;
}

/** Turns notifications off for this browser. */
export async function unregisterPush(api: Api): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  await api.removePushSubscription(sub.endpoint).catch(() => undefined);
  await sub.unsubscribe().catch(() => false);
}

/** Taps are handled by the service worker, which opens the notification's screen. */
export function onNotificationTap(_onOpen: (data: Record<string, unknown>) => void): () => void {
  return () => undefined;
}
