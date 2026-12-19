/**
 * One-tap links in emails and texts (rules in packages/domain/src/links.ts).
 *
 *   createLink          makes a link for one person and one app screen. Used
 *                       here (sign-in, email confirmation) and by the delivery
 *                       jobs (digests, alerts), inside their transactions too.
 *   redeemLink          what the web app's /go/<token> page calls: signs the
 *                       person in once and says which screen to open.
 *   requestSignInLink   "Email me a sign-in link".
 *   sendVerification    the "confirm your email" email (after sign-up, or on request).
 *
 * Tokens are 256-bit random strings; only their SHA-256 is stored, like
 * refresh tokens. A link sent by email also confirms that email address.
 */
import type { AppName, User as UserDto } from "@trevana/contracts";
import {
  LINK_TTL_MS,
  type LinkPurpose,
  PASSWORD_RESET_PURPOSES,
  PASSWORD_RESETS_PER_HOUR,
  SIGN_IN_LINKS_PER_HOUR,
  VERIFICATION_EMAILS_PER_HOUR,
  type EmailContent,
  linkExpiresAt,
  linkState,
  passwordResetEmail,
  safeLinkPath,
  signInLinkEmail,
  verifyEmailEmail,
} from "@trevana/domain";
import { type AppConfig, focusUrlFrom, teamUrlFrom } from "../../config.js";
import type { Deps } from "../../deps.js";
import { AppError, notFound, unauthorized } from "../../errors.js";
import { randomToken, sha256 } from "../../lib/secrets.js";
import { toUserDto } from "../dto.js";
import { type IssuedTokens, issueSession } from "./sessions.js";

type LinkDb = Pick<Deps["db"], "messageLink">;

/** Purposes that are only ever sent by email, so using one confirms the address. */
const EMAILED: ReadonlySet<LinkPurpose> = new Set(["SIGN_IN", "VERIFY_EMAIL", "PASSWORD_RESET"]);
const HOUR_MS = 60 * 60_000;

/** The web address of each Trevana app (Family at APP_URL, Team at TEAM_APP_URL, Focus at FOCUS_APP_URL). */
export function appUrlFor(
  config: Pick<AppConfig, "appUrl"> & Partial<Pick<AppConfig, "teamAppUrl" | "focusAppUrl">>,
  app?: AppName,
): string {
  if (app === "team") return config.teamAppUrl ?? teamUrlFrom(config.appUrl);
  if (app === "focus") return config.focusAppUrl ?? focusUrlFrom(config.appUrl);
  return config.appUrl;
}

/**
 * Creates a link and returns its full URL (https://trevana.app/go/<token>, or
 * https://team.trevana.app/go/<token> for `app: "team"`). Both apps have the
 * /go page and use the same account, so the token works in either.
 */
export async function createLink(
  deps: {
    config: Pick<AppConfig, "appUrl"> & Partial<Pick<AppConfig, "teamAppUrl" | "focusAppUrl">>;
  },
  db: LinkDb,
  input: { userId: string; purpose: LinkPurpose; path: string; app?: AppName | undefined },
  now: Date,
): Promise<string> {
  const token = randomToken();
  await db.messageLink.create({
    data: {
      tokenHash: sha256(token),
      userId: input.userId,
      purpose: input.purpose,
      path: safeLinkPath(input.path),
      createdAt: now,
      expiresAt: linkExpiresAt(input.purpose, now),
    },
  });
  return `${appUrlFor(deps.config, input.app)}/go/${token}`;
}

const LINK_MESSAGES = {
  used: ["LINK_USED", "This link was already used. Sign in, or ask for a new link."],
  expired: ["LINK_EXPIRED", "This link has expired. Sign in, or ask for a new link."],
  unknown: ["LINK_INVALID", "This link doesn't work. Sign in, or ask for a new link."],
} as const;
const invalidLink = (why: keyof typeof LINK_MESSAGES) => {
  const [code, message] = LINK_MESSAGES[why];
  return unauthorized(code, message);
};

export interface RedeemedLink {
  user: UserDto;
  /** Absent when the caller was already signed in as this person (see below). */
  tokens?: IssuedTokens;
  path: string;
}

/**
 * Signs the link's person in and returns the screen to open. `callerUserId`
 * is who the request is already signed in as, if anyone: opening a used or
 * expired link as that same person just opens the screen, with no new session.
 */
export async function redeemLink(
  deps: Deps,
  token: string,
  callerUserId: string | null,
): Promise<RedeemedLink> {
  const now = deps.now();
  const link = await deps.db.messageLink.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: true },
  });
  if (!link) throw invalidLink("unknown");
  const sameCaller = callerUserId === link.userId;

  const state = linkState(link, now);
  if (state !== "valid") {
    if (sameCaller) return { user: toUserDto(link.user), path: link.path };
    throw invalidLink(state);
  }

  // Conditional update: two taps racing on one link can't both sign in.
  const claimed = await deps.db.messageLink.updateMany({
    where: { id: link.id, usedAt: null },
    data: { usedAt: now },
  });
  if (claimed.count === 0) {
    if (sameCaller) return { user: toUserDto(link.user), path: link.path };
    throw invalidLink("used");
  }

  let user = link.user;
  if (EMAILED.has(link.purpose) && user.email !== null && user.emailVerifiedAt === null) {
    user = await deps.db.user.update({ where: { id: user.id }, data: { emailVerifiedAt: now } });
  }
  const fromEmailedLink = PASSWORD_RESET_PURPOSES.has(link.purpose);
  return {
    user: toUserDto(user),
    tokens: await issueSession(deps, user.id, { fromEmailedLink }),
    path: link.path,
  };
}

/** Sends one email; false (instead of throwing) when the provider fails. */
async function trySend(deps: Deps, to: string, content: EmailContent): Promise<boolean> {
  try {
    await deps.email.send({ to, ...content });
    return true;
  } catch {
    return false;
  }
}

async function linksInLastHour(deps: Deps, userId: string, purpose: LinkPurpose, now: Date) {
  return deps.db.messageLink.count({
    where: { userId, purpose, createdAt: { gt: new Date(now.getTime() - HOUR_MS) } },
  });
}

export type SignInLinkOutcome = "sent" | "no-account" | "limited" | "send-failed";

/**
 * "Email me a sign-in link". The route answers the same way whatever happens,
 * so the response never says whether an email has an account. (Sign-up's
 * "email taken" answer already does, so this isn't the only guard; the per-IP
 * rate limit on both routes is.)
 */
export async function requestSignInLink(deps: Deps, email: string): Promise<SignInLinkOutcome> {
  const now = deps.now();
  const user = await deps.db.user.findUnique({ where: { email } });
  if (!user?.email) return "no-account";
  if ((await linksInLastHour(deps, user.id, "SIGN_IN", now)) >= SIGN_IN_LINKS_PER_HOUR) {
    return "limited";
  }
  const url = await createLink(
    deps,
    deps.db,
    { userId: user.id, purpose: "SIGN_IN", path: "/" },
    now,
  );
  const content = signInLinkEmail({
    name: user.displayName,
    url,
    minutes: LINK_TTL_MS.SIGN_IN / 60_000,
  });
  return (await trySend(deps, user.email, content)) ? "sent" : "send-failed";
}

/**
 * "Forgot your password?": an email whose link signs in and opens Change
 * password, where the old password isn't needed (canSkipCurrentPassword).
 * Like the sign-in link, the route answers the same way whatever happens.
 */
export async function requestPasswordReset(
  deps: Deps,
  email: string,
  app: AppName = "family",
): Promise<SignInLinkOutcome> {
  const now = deps.now();
  const user = await deps.db.user.findUnique({ where: { email } });
  if (!user?.email) return "no-account";
  if ((await linksInLastHour(deps, user.id, "PASSWORD_RESET", now)) >= PASSWORD_RESETS_PER_HOUR) {
    return "limited";
  }
  const url = await createLink(
    deps,
    deps.db,
    { userId: user.id, purpose: "PASSWORD_RESET", path: "/password", app },
    now,
  );
  const content = passwordResetEmail({
    name: user.displayName,
    url,
    minutes: LINK_TTL_MS.PASSWORD_RESET / 60_000,
    app,
  });
  return (await trySend(deps, user.email, content)) ? "sent" : "send-failed";
}

export type VerificationOutcome = "sent" | "already-verified" | "send-failed";

/**
 * The "confirm your email" email. After sign-up it's sent once; asked for
 * again from the app, it's limited to a few an hour (429 beyond that).
 */
export async function sendVerification(
  deps: Deps,
  userId: string,
  options: { limit: boolean; app?: AppName | undefined },
): Promise<VerificationOutcome> {
  const now = deps.now();
  const user = await deps.db.user.findUnique({ where: { id: userId } });
  if (!user?.email) throw notFound("NO_EMAIL", "This profile has no email address.");
  if (user.emailVerifiedAt) return "already-verified";
  if (
    options.limit &&
    (await linksInLastHour(deps, user.id, "VERIFY_EMAIL", now)) >= VERIFICATION_EMAILS_PER_HOUR
  ) {
    throw new AppError(
      429,
      "TOO_MANY_EMAILS",
      "We've sent a few already. Check your inbox (and spam folder), or try again in an hour.",
    );
  }
  const url = await createLink(
    deps,
    deps.db,
    { userId: user.id, purpose: "VERIFY_EMAIL", path: "/", app: options.app },
    now,
  );
  const content = verifyEmailEmail({ name: user.displayName, url, app: options.app });
  return (await trySend(deps, user.email, content)) ? "sent" : "send-failed";
}

/** Daily housekeeping: links past their expiry are useless; delete them. */
export async function deleteExpiredLinks(deps: Pick<Deps, "db" | "now">): Promise<number> {
  const { count } = await deps.db.messageLink.deleteMany({
    where: { expiresAt: { lt: deps.now() } },
  });
  return count;
}
