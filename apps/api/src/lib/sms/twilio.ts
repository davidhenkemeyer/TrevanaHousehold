/**
 * Twilio: sending texts (REST API) and checking that inbound webhooks
 * really come from Twilio (X-Twilio-Signature).
 *
 * US texting needs a registered sender before carriers deliver it: a
 * toll-free number with toll-free verification, or a local number on an
 * A2P 10DLC campaign. See docs/deploy.md.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { SmsSender } from "./types.js";

export interface TwilioConfig {
  accountSid: string;
  authToken: string;
  /** The sending number (E.164) or a Messaging Service SID ("MG..."). */
  from: string;
}

/** Twilio error: "Attempt to send to unsubscribed recipient". */
const UNSUBSCRIBED = 21610;

export function createTwilioSms(config: TwilioConfig, doFetch: typeof fetch = fetch): SmsSender {
  const url = `https://api.twilio.com/2010-04-01/Accounts/${config.accountSid}/Messages.json`;
  const auth = Buffer.from(`${config.accountSid}:${config.authToken}`).toString("base64");
  const sender = config.from.startsWith("MG")
    ? { MessagingServiceSid: config.from }
    : { From: config.from };
  return {
    available: true,
    async send(to, body) {
      let res: Response;
      try {
        res = await doFetch(url, {
          method: "POST",
          headers: {
            authorization: `Basic ${auth}`,
            "content-type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({ To: to, Body: body, ...sender }),
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        return { ok: false, optedOut: false };
      }
      if (res.ok) return { ok: true, optedOut: false };
      const error = (await res.json().catch(() => ({}))) as { code?: number };
      return { ok: false, optedOut: error.code === UNSUBSCRIBED };
    },
  };
}

/**
 * Twilio signs each webhook: base64(HMAC-SHA1(authToken, url + each POST
 * parameter's name and value, sorted by name)). `url` is the exact public
 * address Twilio called (behind a proxy, not the one the server sees).
 */
export function twilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string>,
): string {
  const data = Object.keys(params)
    .sort()
    .reduce((acc, key) => acc + key + params[key], url);
  return createHmac("sha1", authToken).update(data).digest("base64");
}

export function validTwilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string>,
  signature: string | undefined,
): boolean {
  if (!signature) return false;
  const expected = Buffer.from(twilioSignature(authToken, url, params));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** No Twilio settings (production before texting is set up): texts aren't available. */
export const unavailableSms: SmsSender = {
  available: false,
  send: () => Promise.resolve({ ok: false, optedOut: false }),
};
