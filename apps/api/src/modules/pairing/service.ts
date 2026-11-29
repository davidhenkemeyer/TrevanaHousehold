/**
 * Pairing a kid's own phone with their profile.
 *
 *   1. A parent taps "Set up Billy's phone": createPairingCode issues an
 *      8-character code (about 39 bits of randomness), valid for 10 minutes.
 *   2. On Billy's phone, the code is entered: pair() signs the phone in as
 *      Billy, with a normal long-lived session.
 *
 * Login codes (createLoginCode, claimLogin) work the same way for a kid who
 * should get an email and password of their own, keeping their history.
 *
 * Codes are single use, stored only as hashes, and replaced when a new one is
 * issued for the same kid and purpose. The pair endpoint is rate-limited, so guessing a
 * live code is impractical.
 */
import { randomInt } from "node:crypto";
import {
  type ClaimLoginBody,
  PAIRING_ALPHABET,
  PAIRING_CODE_LENGTH,
  type PairingCodeResponse,
} from "@trevana/contracts";
import type { Deps } from "../../deps.js";
import { badRequest, conflict, forbidden, isUniqueViolation, notFound } from "../../errors.js";
import { hashSecret } from "../../lib/secrets.js";
import { sendVerification } from "../auth/links.js";
import { sha256 } from "../../lib/secrets.js";
import { requireParent } from "../access.js";
import { type IssuedAuth, issueSession } from "../auth/sessions.js";
import { toUserDto } from "../dto.js";

export const PAIRING_TTL_MINUTES = 10;

function generateCode(): string {
  let code = "";
  for (let i = 0; i < PAIRING_CODE_LENGTH; i++) {
    code += PAIRING_ALPHABET[randomInt(PAIRING_ALPHABET.length)];
  }
  return code;
}

/** "ABCD2345" → "ABCD-2345", easier to read out and type. */
const display = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

export async function createPairingCode(
  deps: Deps,
  userId: string,
  familyId: string,
  membershipId: string,
): Promise<PairingCodeResponse> {
  const parent = await requireParent(deps.db, familyId, userId);
  const target = await deps.db.membership.findFirst({
    where: { id: membershipId, familyId, active: true },
  });
  if (!target) throw notFound("MEMBER_NOT_FOUND", "Family member not found.");
  if (target.role !== "CHILD") {
    throw forbidden(
      "PAIRING_KIDS_ONLY",
      "Parents sign in on their own phones with email and password.",
    );
  }

  const now = deps.now();
  const code = generateCode();
  const expiresAt = new Date(now.getTime() + PAIRING_TTL_MINUTES * 60_000);
  await deps.db.$transaction(async (tx) => {
    // Only the newest code for a kid works.
    await tx.pairingCode.deleteMany({ where: { membershipId, purpose: "DEVICE", usedAt: null } });
    await tx.pairingCode.create({
      data: {
        membershipId,
        codeHash: sha256(code),
        expiresAt,
        createdById: parent.id,
        createdAt: now,
      },
    });
  });
  return { code: display(code), expiresAt: expiresAt.toISOString() };
}

/** Signs this device in as the kid the code was issued for. `code` is already normalized. */
export async function pair(deps: Deps, code: string): Promise<IssuedAuth> {
  const now = deps.now();
  const invalid = () =>
    badRequest(
      "INVALID_PAIRING_CODE",
      "That code isn't valid or has expired. Ask a parent for a new one.",
    );

  const userId = await deps.db.$transaction(async (tx) => {
    const found = await tx.pairingCode.findUnique({
      where: { codeHash: sha256(code) },
      include: { membership: true },
    });
    if (
      !found ||
      found.purpose !== "DEVICE" ||
      found.usedAt ||
      found.expiresAt <= now ||
      !found.membership.active
    ) {
      throw invalid();
    }
    // Claim it atomically: two phones racing with one code can't both win.
    const claimed = await tx.pairingCode.updateMany({
      where: { id: found.id, usedAt: null },
      data: { usedAt: now },
    });
    if (claimed.count === 0) throw invalid();
    return found.membership.userId;
  });

  const user = await deps.db.user.findUniqueOrThrow({ where: { id: userId } });
  return { user: toUserDto(user), tokens: await issueSession(deps, userId) };
}

// Giving a kid profile its own login (so it can sign in anywhere, and become a parent).

export const LOGIN_CODE_TTL_MINUTES = 30;

/**
 * A parent makes a one-time code; on their own device, the kid enters it with
 * an email and password of their own. The profile keeps its history, points,
 * and badges. A code, not an email, so it works on servers without email.
 */
export async function createLoginCode(
  deps: Deps,
  userId: string,
  familyId: string,
  membershipId: string,
): Promise<PairingCodeResponse> {
  const parent = await requireParent(deps.db, familyId, userId);
  const target = await deps.db.membership.findFirst({
    where: { id: membershipId, familyId, active: true },
    include: { user: true },
  });
  if (!target) throw notFound("MEMBER_NOT_FOUND", "Family member not found.");
  if (target.user.email) {
    throw badRequest("ALREADY_HAS_LOGIN", `${target.user.displayName} already has a login.`);
  }
  if (target.user.isDemo) {
    throw forbidden("DEMO_READ_ONLY", "This is the demo, so changes are turned off.");
  }
  const now = deps.now();
  const code = generateCode();
  const expiresAt = new Date(now.getTime() + LOGIN_CODE_TTL_MINUTES * 60_000);
  await deps.db.$transaction(async (tx) => {
    await tx.pairingCode.deleteMany({ where: { membershipId, purpose: "LOGIN", usedAt: null } });
    await tx.pairingCode.create({
      data: {
        membershipId,
        purpose: "LOGIN",
        codeHash: sha256(code),
        expiresAt,
        createdById: parent.id,
        createdAt: now,
      },
    });
  });
  return { code: display(code), expiresAt: expiresAt.toISOString() };
}

/** The kid's side: the code plus their new email and password. Signs them in. */
export async function claimLogin(deps: Deps, body: ClaimLoginBody): Promise<IssuedAuth> {
  const now = deps.now();
  const invalid = () =>
    badRequest(
      "INVALID_LOGIN_CODE",
      "That code isn't valid or has expired. Ask a parent for a new one.",
    );
  // Hash outside the transaction: argon2 is slow.
  const passwordHash = await hashSecret(body.password);

  let userId: string;
  try {
    userId = await deps.db.$transaction(async (tx) => {
      const found = await tx.pairingCode.findUnique({
        where: { codeHash: sha256(body.code) },
        include: { membership: { include: { user: true } } },
      });
      if (
        !found ||
        found.purpose !== "LOGIN" ||
        found.usedAt ||
        found.expiresAt <= now ||
        !found.membership.active ||
        found.membership.user.email
      ) {
        throw invalid();
      }
      const claimed = await tx.pairingCode.updateMany({
        where: { id: found.id, usedAt: null },
        data: { usedAt: now },
      });
      if (claimed.count === 0) throw invalid();
      await tx.user.update({
        where: { id: found.membership.userId },
        data: { email: body.email, passwordHash },
      });
      return found.membership.userId;
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw conflict(
        "EMAIL_TAKEN",
        "An account with that email already exists. Use another email.",
      );
    }
    throw error;
  }
  // "Confirm your email", where the server has email (it's fine if it doesn't).
  await sendVerification(deps, userId, { limit: false });
  const user = await deps.db.user.findUniqueOrThrow({ where: { id: userId } });
  return { user: toUserDto(user), tokens: await issueSession(deps, userId) };
}
