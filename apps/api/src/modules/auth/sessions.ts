/**
 * Sessions = a short-lived access token (JWT) + a long-lived refresh token.
 *
 * Refresh tokens are single-use: every refresh revokes the old token and
 * issues a new one. If an already-used token shows up again, someone else has
 * a copy, so every session of that user is revoked (refresh-token reuse
 * detection, per OAuth 2.0 security best practice).
 *
 * One exception, a short grace period: a token that was rotated in the last
 * 30 seconds, whose replacement is still in use, gets a fresh pair of its own
 * instead. That's two of the person's own tabs (or Trevana Family and Trevana
 * Team, which share the sign-in cookie) refreshing at the same moment, not
 * theft; treating it as theft would sign them out everywhere.
 */
import type { AuthResponse, Tokens } from "@trevana/contracts";
import type { Deps } from "../../deps.js";
import { unauthorized } from "../../errors.js";
import { randomToken, sha256 } from "../../lib/secrets.js";

const MS_PER_DAY = 86_400_000;
/** How long a just-rotated refresh token may still be used by a racing request. */
export const REFRESH_RACE_GRACE_MS = 30_000;

/**
 * Tokens as issued, always with the refresh token. The route decides how it
 * reaches the client: in the body (native apps) or as an httpOnly cookie
 * (the web app; see plugins/webSession.ts).
 */
export type IssuedTokens = Tokens & { refreshToken: string };
export type IssuedAuth = Omit<AuthResponse, "tokens"> & { tokens: IssuedTokens };

type TxOrDb = Pick<Deps["db"], "refreshToken">;

async function createRefreshToken(
  deps: Deps,
  db: TxOrDb,
  userId: string,
  now: Date,
  linkSignInAt: Date | null = null,
) {
  const token = randomToken();
  const expiresAt = new Date(now.getTime() + deps.config.refreshTokenTtlDays * MS_PER_DAY);
  const row = await db.refreshToken.create({
    data: { userId, tokenHash: sha256(token), expiresAt, createdAt: now, linkSignInAt },
  });
  return { token, expiresAt, id: row.id };
}

async function toTokens(
  deps: Deps,
  userId: string,
  now: Date,
  refresh: { token: string; expiresAt: Date },
): Promise<IssuedTokens> {
  const access = await deps.accessTokens.sign(userId, now);
  return {
    accessToken: access.token,
    accessTokenExpiresAt: access.expiresAt.toISOString(),
    refreshToken: refresh.token,
    refreshTokenExpiresAt: refresh.expiresAt.toISOString(),
  };
}

/**
 * Starts a new session for a user (sign-up, login, profile switch).
 * `fromEmailedLink`: the session starts from a link sent to their email
 * (see canSkipCurrentPassword).
 */
export async function issueSession(
  deps: Deps,
  userId: string,
  options: { fromEmailedLink?: boolean } = {},
): Promise<IssuedTokens> {
  const now = deps.now();
  const linkSignInAt = options.fromEmailedLink ? now : null;
  const refresh = await createRefreshToken(deps, deps.db, userId, now, linkSignInAt);
  return toTokens(deps, userId, now, refresh);
}

/** The live session a refresh token belongs to, if it's this user's. */
export async function currentSession(
  deps: Deps,
  userId: string,
  refreshToken: string | undefined,
): Promise<{ id: string; linkSignInAt: Date | null } | null> {
  if (!refreshToken) return null;
  const row = await deps.db.refreshToken.findUnique({
    where: { tokenHash: sha256(refreshToken) },
  });
  if (!row || row.userId !== userId || row.revokedAt || row.expiresAt <= deps.now()) return null;
  return { id: row.id, linkSignInAt: row.linkSignInAt };
}

const invalidRefresh = () =>
  unauthorized("INVALID_REFRESH_TOKEN", "Your session has ended. Sign in again.");

/** Exchanges a refresh token for a new token pair. */
export async function rotateSession(deps: Deps, refreshToken: string): Promise<IssuedTokens> {
  const now = deps.now();
  const existing = await deps.db.refreshToken.findUnique({
    where: { tokenHash: sha256(refreshToken) },
  });
  if (!existing) throw invalidRefresh();

  if (existing.revokedAt) {
    if (await isRefreshRace(deps, existing, now)) return siblingTokens(deps, existing, now);
    await revokeAllSessions(deps, existing.userId);
    throw invalidRefresh();
  }
  if (existing.expiresAt <= now) throw invalidRefresh();

  const fresh = await deps.db.$transaction(async (tx) => {
    // Conditional update: if two requests race with the same token, only one
    // wins; the loser is treated as reuse below.
    const claimed = await tx.refreshToken.updateMany({
      where: { id: existing.id, revokedAt: null },
      data: { revokedAt: now },
    });
    if (claimed.count === 0) return null;
    const next = await createRefreshToken(deps, tx, existing.userId, now, existing.linkSignInAt);
    await tx.refreshToken.update({ where: { id: existing.id }, data: { replacedById: next.id } });
    return next;
  });
  if (!fresh) {
    // Lost a race with another request using the same token.
    const raced = await deps.db.refreshToken.findUniqueOrThrow({ where: { id: existing.id } });
    if (await isRefreshRace(deps, raced, now)) return siblingTokens(deps, raced, now);
    await revokeAllSessions(deps, existing.userId);
    throw invalidRefresh();
  }
  return toTokens(deps, existing.userId, now, fresh);
}

interface RotatedToken {
  userId: string;
  revokedAt: Date | null;
  replacedById: string | null;
  linkSignInAt: Date | null;
}

/**
 * Benign reuse: rotated (not logged out or revoked) moments ago, and its
 * replacement is still alive or was itself rotated. A password change or
 * "sign out everywhere" revokes the replacement too, so this never revives a
 * session that was ended on purpose.
 */
async function isRefreshRace(deps: Deps, token: RotatedToken, now: Date): Promise<boolean> {
  if (!token.revokedAt || !token.replacedById) return false;
  if (now.getTime() - token.revokedAt.getTime() > REFRESH_RACE_GRACE_MS) return false;
  const next = await deps.db.refreshToken.findUnique({ where: { id: token.replacedById } });
  return next !== null && (next.revokedAt === null || next.replacedById !== null);
}

async function siblingTokens(deps: Deps, token: RotatedToken, now: Date): Promise<IssuedTokens> {
  const refresh = await createRefreshToken(deps, deps.db, token.userId, now, token.linkSignInAt);
  return toTokens(deps, token.userId, now, refresh);
}

/** Ends one session. Unknown or already-revoked tokens are ignored (logout is idempotent). */
export async function revokeSession(deps: Deps, refreshToken: string): Promise<void> {
  await deps.db.refreshToken.updateMany({
    where: { tokenHash: sha256(refreshToken), revokedAt: null },
    data: { revokedAt: deps.now() },
  });
}

export async function revokeAllSessions(deps: Deps, userId: string): Promise<void> {
  await deps.db.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: deps.now() },
  });
}
