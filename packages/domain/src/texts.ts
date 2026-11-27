/**
 * Daily texts (a Pro feature): phone numbers, consent, codes, keywords, and
 * the words of every text.
 *
 * Rules (US carrier and CTIA requirements, and plain courtesy):
 *   - Texts are opt-in: a parent enters a US or Canadian number, agrees to
 *     SMS_CONSENT_TEXT (stored with the time), and proves the number with a
 *     6-digit code. Only then does a confirmation text go out.
 *   - STOP (and its synonyms) always stops every text at once; START resumes.
 *     Twilio also handles these words itself; we record them so the app
 *     knows, and never text an opted-out number.
 *   - One summary a day, at the person's digest time, never in quiet hours.
 *   - Codes are short-lived and limited per account and per number, so the
 *     code endpoint can't be used to send texts to strangers.
 */

/** Shown next to the consent checkbox, and stored with the time it was accepted. */
export const SMS_CONSENT_TEXT =
  "I agree to get one text a day from Trevana Family with my family's chores and a link to the app. Msg & data rates may apply. Reply STOP to stop, HELP for help.";

export const PHONE_CODE_TTL_MS = 10 * 60_000;
export const PHONE_CODE_MAX_ATTEMPTS = 5;
/** Codes sent per account, and per number, in 24 hours. */
export const PHONE_CODES_PER_DAY = 5;

/**
 * A US or Canadian number as E.164 ("+15552345678"), or null. Accepts the
 * usual ways of writing one: (555) 234-5678, 555.234.5678, +1 555 234 5678.
 */
export function normalizeUsPhone(input: string): string | null {
  if (/[a-z]/i.test(input)) return null;
  let digits = input.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  // NANP: area code and exchange both start with 2-9.
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(digits)) return null;
  return `+1${digits}`;
}

/** "+15552345678" → "(555) 234-5678". */
export function formatUsPhone(e164: string): string {
  const d = e164.replace(/^\+1/, "");
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : e164;
}

const STOP_WORDS = new Set([
  "STOP",
  "STOPALL",
  "UNSUBSCRIBE",
  "CANCEL",
  "END",
  "QUIT",
  "REVOKE",
  "OPTOUT",
]);
const START_WORDS = new Set(["START", "UNSTOP", "YES"]);
const HELP_WORDS = new Set(["HELP", "INFO"]);

/** What a reply means, by the carriers' standard keywords (the whole message, any case). */
export function smsKeyword(body: string): "stop" | "start" | "help" | null {
  const word = body
    .trim()
    .toUpperCase()
    .replace(/[.!]+$/, "");
  if (STOP_WORDS.has(word)) return "stop";
  if (START_WORDS.has(word)) return "start";
  if (HELP_WORDS.has(word)) return "help";
  return null;
}

export const smsCodeText = (code: string) =>
  `Your Trevana code is ${code}. It expires in 10 minutes. If you didn't ask for it, ignore this text.`;

/** Sent once, right after a number is confirmed (required by US carriers). */
export const SMS_CONFIRMATION_TEXT =
  "Trevana Family: you'll get your daily chore summary by text. Msg & data rates may apply. Reply HELP for help, STOP to opt out.";

/**
 * The daily summary by text. Plain ASCII, so carriers send it in the cheaper
 * 160-character segments (one "·" would switch the whole text to 70).
 */
export function digestSms(input: { name: string; parts: string[]; url: string }): string {
  const first = input.name.trim().split(/\s+/)[0] ?? "";
  const ascii = (s: string) => s.replace(/[^\x20-\x7E]/g, "").trim();
  const greeting = ascii(first) ? `Hi ${ascii(first)}!` : "Hi!";
  return `Trevana: ${greeting} ${input.parts.map(ascii).join(", ")}. ${input.url} Reply STOP to end.`;
}
