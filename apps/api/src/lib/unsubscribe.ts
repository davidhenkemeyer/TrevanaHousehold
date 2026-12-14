/**
 * Unsubscribe links in emails. The token is a membership id plus an HMAC of
 * it, so it needs no database row and never expires (an unsubscribe link
 * should work as long as the emails keep coming). It can only turn emails
 * off for that one membership, nothing else.
 *
 *   unsubscribePageUrl  the footer link: the web app's /unsubscribe page,
 *                       which confirms on screen (and POSTs the token);
 *   unsubscribePostUrl  the List-Unsubscribe header: mail apps POST to it
 *                       directly for one-click unsubscribe (RFC 8058).
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { AppConfig } from "../config.js";

type Keys = Pick<AppConfig, "jwtSecret">;

function signature(config: Keys, membershipId: string): string {
  return createHmac("sha256", config.jwtSecret)
    .update(`trevana-unsubscribe:${membershipId}`)
    .digest("base64url")
    .slice(0, 32);
}

export function unsubscribeToken(config: Keys, membershipId: string): string {
  return `${membershipId}.${signature(config, membershipId)}`;
}

/** The membership id a token is for, or null if it isn't one of ours. */
export function readUnsubscribeToken(config: Keys, token: string): string | null {
  const [membershipId, sig] = token.split(".");
  if (!membershipId || !sig || !/^[0-9a-f-]{36}$/.test(membershipId)) return null;
  const expected = Buffer.from(signature(config, membershipId));
  const given = Buffer.from(sig);
  return given.length === expected.length && timingSafeEqual(given, expected) ? membershipId : null;
}

export function unsubscribePageUrl(
  config: Keys & Pick<AppConfig, "appUrl">,
  membershipId: string,
): string {
  return `${config.appUrl}/unsubscribe?token=${unsubscribeToken(config, membershipId)}`;
}

export function unsubscribePostUrl(
  config: Keys & Pick<AppConfig, "apiUrl">,
  membershipId: string,
): string {
  return `${config.apiUrl}/v1/email/unsubscribe?token=${unsubscribeToken(config, membershipId)}`;
}

/** Headers for one-click unsubscribe in mail apps (Gmail, Yahoo, Apple Mail). */
export function unsubscribeHeaders(
  config: Keys & Pick<AppConfig, "apiUrl">,
  membershipId: string,
): Record<string, string> {
  return {
    "List-Unsubscribe": `<${unsubscribePostUrl(config, membershipId)}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}

// Trevana Focus: its daily email is per person (no membership), so its
// tokens name the user instead, signed under their own label so a Family
// token can never be used as a Focus one or the other way round.

const FOCUS_PREFIX = "focus";

function focusSignature(config: Keys, userId: string): string {
  return createHmac("sha256", config.jwtSecret)
    .update(`trevana-unsubscribe:focus:${userId}`)
    .digest("base64url")
    .slice(0, 32);
}

export function focusUnsubscribeToken(config: Keys, userId: string): string {
  return `${FOCUS_PREFIX}.${userId}.${focusSignature(config, userId)}`;
}

/** The user id a Focus token is for, or null if it isn't one of ours. */
export function readFocusUnsubscribeToken(config: Keys, token: string): string | null {
  const [prefix, userId, sig] = token.split(".");
  if (prefix !== FOCUS_PREFIX || !userId || !sig || !/^[0-9a-f-]{36}$/.test(userId)) return null;
  const expected = Buffer.from(focusSignature(config, userId));
  const given = Buffer.from(sig);
  return given.length === expected.length && timingSafeEqual(given, expected) ? userId : null;
}

/** The footer link: the Focus app's /unsubscribe page, which confirms on screen. */
export function focusUnsubscribePageUrl(
  config: Keys & Pick<AppConfig, "focusAppUrl">,
  userId: string,
): string {
  return `${config.focusAppUrl}/unsubscribe?token=${focusUnsubscribeToken(config, userId)}`;
}

/** One-click unsubscribe headers for the Focus daily email. */
export function focusUnsubscribeHeaders(
  config: Keys & Pick<AppConfig, "apiUrl">,
  userId: string,
): Record<string, string> {
  const url = `${config.apiUrl}/v1/focus/unsubscribe?token=${focusUnsubscribeToken(config, userId)}`;
  return { "List-Unsubscribe": `<${url}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
}
