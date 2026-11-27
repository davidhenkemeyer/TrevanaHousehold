/**
 * Which "add Trevana to your home screen" help to show, if any.
 *
 *   installed  already running as an installed app: no help
 *   prompt     the browser offers its own install dialog (Android Chrome,
 *              desktop Chrome and Edge): an "Install" button opens it
 *   ios        iPhone or iPad: no install dialog exists, so show the steps
 *              (Share, then Add to Home Screen). Works in Safari, and since
 *              iOS 16.4 in other iOS browsers' share menus too
 *   manual     another phone browser: point at the browser's menu
 *
 * Computers without an install dialog get nothing: the web app works fine in
 * a tab there, and a nag would only get in the way.
 */
export type InstallHint = "prompt" | "ios" | "manual";

export interface InstallEnv {
  userAgent: string;
  /** navigator.maxTouchPoints (iPadOS reports itself as a Mac, but with touch). */
  maxTouchPoints: number;
  /** Running installed: display-mode standalone, or iOS's navigator.standalone. */
  standalone: boolean;
  /** The browser has offered its install dialog (beforeinstallprompt fired). */
  canPrompt: boolean;
}

export function isIos(env: Pick<InstallEnv, "userAgent" | "maxTouchPoints">): boolean {
  return (
    /iPhone|iPad|iPod/.test(env.userAgent) ||
    (/Macintosh/.test(env.userAgent) && env.maxTouchPoints > 1)
  );
}

export function installHint(env: InstallEnv): InstallHint | null {
  if (env.standalone) return null;
  if (env.canPrompt) return "prompt";
  if (isIos(env)) return "ios";
  if (/Android|Mobile/.test(env.userAgent)) return "manual";
  return null;
}

/** The help text for each hint. */
export const INSTALL_STEPS: Record<InstallHint, string> = {
  prompt: "Install Trevana for a home-screen icon that opens full screen, like an app.",
  ios: 'Tap the Share button, then "Add to Home Screen". Trevana then opens full screen, like an app, and can show notifications.',
  manual: 'In your browser\'s menu, choose "Install app" or "Add to Home screen".',
};
