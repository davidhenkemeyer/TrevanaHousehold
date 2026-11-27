/**
 * Daily texts (Pro): adding a phone number, confirming it with a code,
 * removing it, and replies (STOP / START) from Twilio's webhook. The texts
 * themselves go out from the digest job (jobs/notifications.ts).
 *
 * Rules are in packages/domain/src/texts.ts: opt-in with stored consent,
 * a 6-digit code (argon2id-hashed, 10 minutes, 5 tries), limits per account
 * and per number, and STOP always wins.
 */
import { randomInt } from "node:crypto";
import type { StartPhoneBody, TextsStatus } from "@trevana/contracts";
import {
  PHONE_CODES_PER_DAY,
  PHONE_CODE_MAX_ATTEMPTS,
  PHONE_CODE_TTL_MS,
  SMS_CONFIRMATION_TEXT,
  SMS_CONSENT_TEXT,
  normalizeUsPhone,
  resolvePrefs,
  smsCodeText,
  smsKeyword,
  textsAllowed,
} from "@trevana/domain";
import type { Deps } from "../../deps.js";
import { AppError, badRequest, forbidden, notFound } from "../../errors.js";
import { hashSecret, verifySecret } from "../../lib/secrets.js";
import { planOf, planSelect, proRequired } from "../plans/service.js";

const DAY_MS = 24 * 60 * 60_000;

export async function textsStatus(deps: Deps, userId: string): Promise<TextsStatus> {
  const user = await deps.db.user.findUnique({ where: { id: userId } });
  if (!user) throw notFound("USER_NOT_FOUND", "Account not found.");
  return {
    available: deps.sms.available,
    phone: user.phoneVerifiedAt ? user.phone : null,
    optedOut: user.smsOptedOutAt !== null,
    consentText: SMS_CONSENT_TEXT,
  };
}

/** Texts need Pro in at least one of the person's families. */
async function requireTextsPlan(deps: Deps, userId: string): Promise<void> {
  const now = deps.now();
  const memberships = await deps.db.membership.findMany({
    where: { userId, active: true },
    select: { family: { select: planSelect } },
  });
  if (!memberships.some((m) => textsAllowed(planOf(m.family, now)))) {
    throw proRequired("textMessages");
  }
}

/** Step 1: they enter a number and agree; a code is texted to it. */
export async function startPhone(deps: Deps, userId: string, body: StartPhoneBody): Promise<void> {
  if (!deps.sms.available) {
    throw new AppError(503, "TEXTS_UNAVAILABLE", "Texts aren't available yet.");
  }
  const user = await deps.db.user.findUnique({ where: { id: userId } });
  if (!user?.email) {
    throw forbidden("PARENTS_ONLY", "Only parents can get texts for now.");
  }
  await requireTextsPlan(deps, userId);
  const phone = normalizeUsPhone(body.phone);
  if (!phone) {
    throw badRequest("INVALID_PHONE", "Enter a US or Canadian mobile number, like (555) 234-5678.");
  }

  // Limits: per account and per number, so this can't be used to text strangers.
  const now = deps.now();
  const since = new Date(now.getTime() - DAY_MS);
  const [byUser, byPhone] = [
    await deps.db.phoneCode.count({ where: { userId, createdAt: { gt: since } } }),
    await deps.db.phoneCode.count({ where: { phone, createdAt: { gt: since } } }),
  ];
  if (byUser >= PHONE_CODES_PER_DAY || byPhone >= PHONE_CODES_PER_DAY) {
    throw new AppError(
      429,
      "TOO_MANY_CODES",
      "We've sent several codes today. Try again tomorrow.",
    );
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await deps.db.phoneCode.create({
    data: {
      userId,
      phone,
      codeHash: await hashSecret(code),
      createdAt: now,
      expiresAt: new Date(now.getTime() + PHONE_CODE_TTL_MS),
    },
  });
  const sent = await deps.sms.send(phone, smsCodeText(code));
  if (sent.optedOut) {
    throw badRequest(
      "PHONE_OPTED_OUT",
      "This number replied STOP to Trevana. Text START to our number first, then try again.",
    );
  }
  if (!sent.ok) {
    throw new AppError(
      502,
      "TEXT_FAILED",
      "Couldn't send the code. Check the number and try again.",
    );
  }
}

/** Step 2: the code from the text. The number becomes theirs, and texts start. */
export async function confirmPhone(deps: Deps, userId: string, code: string): Promise<TextsStatus> {
  const now = deps.now();
  const pending = await deps.db.phoneCode.findFirst({
    where: { userId, usedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (!pending || pending.expiresAt <= now) {
    throw badRequest("CODE_EXPIRED", "That code has expired. Ask for a new one.");
  }
  if (pending.attempts >= PHONE_CODE_MAX_ATTEMPTS) {
    throw new AppError(429, "TOO_MANY_ATTEMPTS", "Too many tries. Ask for a new code.");
  }
  if (!(await verifySecret(pending.codeHash, code))) {
    await deps.db.phoneCode.update({
      where: { id: pending.id },
      data: { attempts: { increment: 1 } },
    });
    throw badRequest("WRONG_CODE", "That code isn't right. Check the text and try again.");
  }

  // Claim the code once (two quick taps can't both confirm).
  const claimed = await deps.db.phoneCode.updateMany({
    where: { id: pending.id, usedAt: null },
    data: { usedAt: now },
  });
  if (claimed.count === 0) throw badRequest("CODE_EXPIRED", "That code was already used.");

  await deps.db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        phone: pending.phone,
        phoneVerifiedAt: now,
        smsConsentAt: now,
        smsConsentText: SMS_CONSENT_TEXT,
        smsOptedOutAt: null,
      },
    });
    // Turn the daily text on in each family they belong to.
    const memberships = await tx.membership.findMany({ where: { userId, active: true } });
    for (const m of memberships) {
      const prefs = resolvePrefs(m.notificationPrefs);
      await tx.membership.update({
        where: { id: m.id },
        data: { notificationPrefs: { ...prefs, channels: { ...prefs.channels, sms: true } } },
      });
    }
  });
  // Carriers require a confirmation text. If it fails, the number is still confirmed.
  await deps.sms.send(pending.phone, SMS_CONFIRMATION_TEXT);
  return textsStatus(deps, userId);
}

/** Removes the number: no more texts, and the consent record goes with it. */
export async function removePhone(deps: Deps, userId: string): Promise<void> {
  await deps.db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        phone: null,
        phoneVerifiedAt: null,
        smsConsentAt: null,
        smsConsentText: null,
        smsOptedOutAt: null,
      },
    });
    const memberships = await tx.membership.findMany({ where: { userId } });
    for (const m of memberships) {
      const prefs = resolvePrefs(m.notificationPrefs);
      await tx.membership.update({
        where: { id: m.id },
        data: { notificationPrefs: { ...prefs, channels: { ...prefs.channels, sms: false } } },
      });
    }
  });
}

/** A reply from someone's phone (Twilio's webhook): STOP and START change who gets texts. */
export async function handleReply(deps: Deps, from: string, body: string): Promise<void> {
  const keyword = smsKeyword(body);
  if (keyword === "stop") {
    await deps.db.user.updateMany({
      where: { phone: from, smsOptedOutAt: null },
      data: { smsOptedOutAt: deps.now() },
    });
  } else if (keyword === "start") {
    await deps.db.user.updateMany({ where: { phone: from }, data: { smsOptedOutAt: null } });
  }
  // HELP and anything else: Twilio's own auto-replies answer; nothing to record.
}

/** A send that Twilio refused because the number replied STOP (error 21610). */
export async function markOptedOut(deps: Pick<Deps, "db" | "now">, phone: string): Promise<void> {
  await deps.db.user.updateMany({
    where: { phone, smsOptedOutAt: null },
    data: { smsOptedOutAt: deps.now() },
  });
}
