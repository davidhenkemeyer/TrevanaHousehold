/**
 * Daily texts (Pro): adding and confirming a phone number. The number is
 * the signed-in person's own; rules live in @trevana/domain (texts.ts).
 */
import { z } from "zod";

export const textsStatusSchema = z.object({
  /** Whether this server can send texts at all (Twilio set up). */
  available: z.boolean(),
  /** The confirmed number (E.164), or null. */
  phone: z.string().nullable(),
  /** They replied STOP: nothing is texted until they reply START. */
  optedOut: z.boolean(),
  /** The wording they agree to, shown next to the checkbox. */
  consentText: z.string(),
});
export type TextsStatus = z.infer<typeof textsStatusSchema>;

export const startPhoneBodySchema = z.strictObject({
  phone: z.string().min(7).max(30),
  /** They ticked the consent checkbox (its wording is textsStatus.consentText). */
  consent: z.literal(true),
});
export type StartPhoneBody = z.infer<typeof startPhoneBodySchema>;

export const confirmPhoneBodySchema = z.strictObject({
  code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code"),
});
export type ConfirmPhoneBody = z.infer<typeof confirmPhoneBodySchema>;
