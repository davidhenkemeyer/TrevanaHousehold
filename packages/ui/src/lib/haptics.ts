/**
 * A short "success" buzz for celebrations and approvals, through the web
 * Vibration API. Android browsers support it; iPhone Safari and desktops
 * don't, and there it quietly does nothing (the confetti still plays).
 */
export function successBuzz(): void {
  try {
    globalThis.navigator?.vibrate?.([12, 60, 18]);
  } catch {
    // Not supported or blocked: feedback is a nicety, never an error.
  }
}
