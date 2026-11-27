/**
 * The browser side of the installable app: the service worker (public/sw.js),
 * the browser's install dialog, and the icon badge. Everything here is best
 * effort: a browser without these features just runs the app in a tab.
 */
import { type InstallEnv, installHint } from "./install";

/** Chrome and Edge's install dialog, offered through `beforeinstallprompt`. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferredPrompt: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());
let started = false;

/**
 * Called once when the app starts. Registers the service worker in production
 * builds only: in development it would cache bundles the dev server rebuilds.
 */
export function startPwa(): void {
  if (started || typeof window === "undefined") return;
  started = true;

  // The browser can offer its install dialog before any screen asks: keep it.
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event as InstallPromptEvent;
    changed();
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    installed = true;
    changed();
  });

  if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
    void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
  }
}

/** Re-render on install changes (for useSyncExternalStore). */
export function subscribeInstall(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether Trevana is running as an installed app right now. */
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    installed ||
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function currentInstallEnv(): InstallEnv | null {
  if (typeof navigator === "undefined") return null;
  return {
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    standalone: isStandalone(),
    canPrompt: deferredPrompt !== null,
  };
}

/** The current hint, as a stable string for useSyncExternalStore. */
export function currentInstallHint() {
  const env = currentInstallEnv();
  return env ? installHint(env) : null;
}

/** Opens the browser's install dialog. Resolves true if the person installs. */
export async function promptInstall(): Promise<boolean> {
  const prompt = deferredPrompt;
  if (!prompt) return false;
  deferredPrompt = null; // each event can prompt only once
  await prompt.prompt();
  const { outcome } = await prompt.userChoice;
  changed();
  return outcome === "accepted";
}

/** Sets (or, for 0, clears) the number on the installed app's icon. */
export function setAppBadge(count: number): void {
  const nav = typeof navigator === "undefined" ? undefined : navigator;
  try {
    if (!nav?.setAppBadge) return;
    void (count > 0 ? nav.setAppBadge(count) : nav.clearAppBadge()).catch(() => undefined);
  } catch {
    // Not supported (or not installed on iOS): the count is a nicety.
  }
}
