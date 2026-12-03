/**
 * Changing a password (GET/POST /v1/auth/password).
 *
 * The current password is required, except just after signing in from an
 * emailed link (canSkipCurrentPassword): that's the "forgot my password"
 * path, and the link already proved the person controls the address.
 *
 * A change signs out every other session and cancels outstanding emailed
 * links (so an old link can't be used to get back in), keeps the session
 * that made it, and emails a notice to a confirmed address. Access tokens
 * already issued to other devices stop working when they expire (15 minutes).
 */
import type { ChangePasswordBody, PasswordStatus } from "@trevana/contracts";
import { canSkipCurrentPassword, passwordChangedEmail } from "@trevana/domain";
import type { Deps } from "../../deps.js";
import { badRequest, notFound } from "../../errors.js";
import { hashSecret, verifySecret } from "../../lib/secrets.js";
import { appUrlFor } from "./links.js";
import { currentSession } from "./sessions.js";

async function loadUser(deps: Deps, userId: string) {
  const user = await deps.db.user.findUnique({ where: { id: userId } });
  if (!user) throw notFound("USER_NOT_FOUND", "Account not found.");
  return user;
}

export async function passwordStatus(
  deps: Deps,
  userId: string,
  refreshToken: string | undefined,
): Promise<PasswordStatus> {
  const user = await loadUser(deps, userId);
  const session = await currentSession(deps, userId, refreshToken);
  return {
    hasPassword: user.passwordHash !== null,
    needsCurrentPassword: !canSkipCurrentPassword(session?.linkSignInAt ?? null, deps.now()),
  };
}

export type ChangePasswordOutcome = { emailed: boolean };

export async function changePassword(
  deps: Deps,
  userId: string,
  body: Pick<ChangePasswordBody, "currentPassword" | "newPassword" | "app">,
  refreshToken: string | undefined,
): Promise<ChangePasswordOutcome> {
  const user = await loadUser(deps, userId);
  if (user.passwordHash === null) {
    throw badRequest(
      "NO_PASSWORD",
      "This profile signs in without a password. A parent can give it its own login from Family.",
    );
  }
  const session = await currentSession(deps, userId, refreshToken);
  const skip = canSkipCurrentPassword(session?.linkSignInAt ?? null, deps.now());
  if (!skip) {
    if (!body.currentPassword) {
      throw badRequest("CURRENT_PASSWORD_REQUIRED", "Enter your current password.");
    }
    if (!(await verifySecret(user.passwordHash, body.currentPassword))) {
      throw badRequest(
        "WRONG_PASSWORD",
        'That isn\'t your current password. Forgot it? Sign out, then tap "Forgot your password?".',
      );
    }
  }

  const passwordHash = await hashSecret(body.newPassword);
  const now = deps.now();
  await deps.db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { passwordHash } });
    // Every other session ends; this one stays signed in.
    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null, ...(session && { id: { not: session.id } }) },
      data: { revokedAt: now },
    });
    // The link's head start is used up, so this session can't skip the check again.
    if (session) {
      await tx.refreshToken.update({ where: { id: session.id }, data: { linkSignInAt: null } });
    }
    // Links not yet used (sign-in, digests) could sign someone back in: cancel them.
    await tx.messageLink.deleteMany({ where: { userId, usedAt: null } });
  });

  let emailed = false;
  if (user.email && user.emailVerifiedAt && deps.email.available) {
    try {
      const app = body.app ?? "family";
      const url = `${appUrlFor(deps.config, app)}/sign-in`;
      await deps.email.send({
        to: user.email,
        ...passwordChangedEmail({ name: user.displayName, url, app }),
      });
      emailed = true;
    } catch {
      // The change stands even if the notice can't be sent.
    }
  }
  return { emailed };
}
