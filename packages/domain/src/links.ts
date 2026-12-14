/**
 * One-tap sign-in links ("message links"): the link in an email or text that
 * signs a person in and opens one screen of the web app, e.g.
 * https://trevana.app/go/<token> → the review queue.
 *
 * Rules:
 *   - A link signs in only the person it was sent to (it proves they control
 *     that email address or phone), works once, and expires.
 *   - It opens one of a short list of app paths (never an arbitrary URL), so a
 *     link can't be turned into a redirect to another site.
 *   - Opening a used or expired link while already signed in as that person
 *     still opens the screen: tapping today's digest twice should just work.
 *   - Sign-in links can be requested only a few times an hour per account, so
 *     the endpoint can't be used to flood someone's inbox.
 */

export const LINK_PURPOSES = [
  /** Asked for on the sign-in screen ("Email me a sign-in link"). */
  "SIGN_IN",
  /** Sent after sign-up (and on request) to confirm the email address. */
  "VERIFY_EMAIL",
  /** In the daily digest (email or text). */
  "DIGEST",
  /** In an instant alert sent by email or text. */
  "INSTANT",
  /** "Forgot your password?": opens Change password, without the old one. */
  "PASSWORD_RESET",
] as const;
export type LinkPurpose = (typeof LINK_PURPOSES)[number];

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** How long each kind of link works. */
export const LINK_TTL_MS: Record<LinkPurpose, number> = {
  SIGN_IN: 15 * MINUTE,
  VERIFY_EMAIL: 72 * HOUR,
  // Until the next morning's digest, with room for a late start.
  DIGEST: 36 * HOUR,
  INSTANT: 24 * HOUR,
  PASSWORD_RESET: 15 * MINUTE,
};

/** Per account, per hour: sign-in links and verification emails asked for. */
export const SIGN_IN_LINKS_PER_HOUR = 5;
export const PASSWORD_RESETS_PER_HOUR = 5;
export const VERIFICATION_EMAILS_PER_HOUR = 3;

export function linkExpiresAt(purpose: LinkPurpose, now: Date): Date {
  return new Date(now.getTime() + LINK_TTL_MS[purpose]);
}

/** The app screens a link may open. Anything else opens Today. */
const LINK_PATHS: readonly RegExp[] = [
  /^\/$/,
  /^\/review$/,
  /^\/notifications$/,
  /^\/notification-settings$/,
  /^\/rewards$/,
  /^\/pro$/,
  /^\/password$/,
  // Trevana Focus: a goal's page.
  /^\/goal\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
  /^\/chore\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
];

export function isLinkPath(path: string): boolean {
  return LINK_PATHS.some((pattern) => pattern.test(path));
}

/** The path to open: the requested one if allowed, otherwise Today. */
export function safeLinkPath(path: string | null | undefined): string {
  return path && isLinkPath(path) ? path : "/";
}

export type LinkState = "valid" | "used" | "expired";

export function linkState(link: { expiresAt: Date; usedAt: Date | null }, now: Date): LinkState {
  if (link.usedAt !== null) return "used";
  return link.expiresAt.getTime() > now.getTime() ? "valid" : "expired";
}

/**
 * Changing a password normally needs the current one. A session started from
 * a link that was emailed (a password-reset or sign-in link, or the
 * confirm-your-email link)
 * proves the person controls the account's address, exactly like a
 * password-reset email, so for a short while after that it may set a new
 * password without the old one. That's the "forgot my password" path:
 * a reset link opens Change password directly.
 * Daily-digest and alert links don't count: they can arrive by text.
 */
export const PASSWORD_RESET_PURPOSES: ReadonlySet<LinkPurpose> = new Set([
  "PASSWORD_RESET",
  "SIGN_IN",
  "VERIFY_EMAIL",
]);

/** How long after an emailed-link sign-in the current password may be skipped. */
export const PASSWORD_RESET_WINDOW_MS = 15 * MINUTE;

export function canSkipCurrentPassword(linkSignInAt: Date | null, now: Date): boolean {
  if (linkSignInAt === null) return false;
  const age = now.getTime() - linkSignInAt.getTime();
  return age >= 0 && age <= PASSWORD_RESET_WINDOW_MS;
}
