import { BASIC_TERMS_VERSIONS, PLAN_TIERS, PRO_FEATURES } from "@trevana/domain";
import { z } from "zod";
import { isoDateTimeSchema } from "./common.js";
import { PAIRING_ALPHABET, normalizePairingCode } from "./pairing.js";

/** A family's plan, as the app shows it. The API decides everything; this is for display. */
export const planSchema = z.object({
  tier: z.enum(PLAN_TIERS),
  /** Why it's Pro, or null on Basic. */
  reason: z.enum(["TRIAL", "SUBSCRIPTION"]).nullable(),
  /** When Pro ends, or null on Basic. */
  endsAt: isoDateTimeSchema.nullable(),
  /** The free trial has been used up. */
  trialUsed: z.boolean(),
  /** A subscription will renew at endsAt (false once cancelled). */
  willRenew: z.boolean(),
  /** STRIPE: bought on the web (manage it in Stripe's billing portal). PROMOTIONAL: a gift. */
  store: z.enum(["STRIPE", "PROMOTIONAL"]).nullable(),
  /** Every Pro feature with whether this family has it now. */
  features: z.record(z.enum(PRO_FEATURES), z.boolean()),
  limits: z.object({
    maxParents: z.int().nullable(),
    maxKids: z.int().nullable(),
    historyDays: z.int().nullable(),
  }),
  /** Which version of Basic the family has (or would drop to): 1 is the first, more generous one. */
  basicTerms: z.union(BASIC_TERMS_VERSIONS.map((v) => z.literal(v))),
});
export type Plan = z.infer<typeof planSchema>;

/** A Pro price, in the currency's smallest unit (cents for USD). */
export const priceSchema = z.object({
  amount: z.int(),
  /** ISO code, lowercase as Stripe gives it, e.g. "usd". */
  currency: z.string(),
  interval: z.enum(["month", "year"]),
});
export type Price = z.infer<typeof priceSchema>;

export const billingPricesSchema = z.object({
  /** Whether this server can sell Pro (Stripe set up). */
  available: z.boolean(),
  monthly: priceSchema.nullable(),
  yearly: priceSchema.nullable(),
});
export type BillingPrices = z.infer<typeof billingPricesSchema>;

export const checkoutBodySchema = z.strictObject({ interval: z.enum(["month", "year"]) });
export type CheckoutBody = z.infer<typeof checkoutBodySchema>;

/** Where to send the browser next: Stripe Checkout or the billing portal. */
export const redirectSchema = z.object({ url: z.url() });
export type Redirect = z.infer<typeof redirectSchema>;

/** Gift codes use the pairing codes' easy-to-read letters: XXXX-XXXX-XXXX. */
export const GIFT_CODE_LENGTH = 12;

export const redeemGiftBodySchema = z.strictObject({
  code: z
    .string()
    .max(30)
    .transform(normalizePairingCode)
    .pipe(
      z
        .string()
        .length(GIFT_CODE_LENGTH, "Gift codes have 12 letters and numbers")
        .regex(new RegExp(`^[${PAIRING_ALPHABET}]+$`), "That doesn't look like a gift code"),
    ),
});
export type RedeemGiftBody = z.infer<typeof redeemGiftBodySchema>;
