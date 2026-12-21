/**
 * Stripe: prices, customers, Checkout, the billing portal, reading a
 * customer's subscription, and verifying webhooks.
 *
 * The API never takes a webhook's word for a family's status: an event only
 * says which customer changed, and syncSubscription asks Stripe for the
 * truth (subscription below).
 */
import Stripe from "stripe";
import type { Billing, BillingInterval, PriceInfo, ProSubscription } from "./types.js";

export interface StripeConfig {
  secretKey: string;
  webhookSecret: string;
  priceMonthly: string;
  priceYearly: string;
  /** The billing-portal configuration (from `stripe:setup`); unset, the account's default. */
  portalConfiguration?: string;
}

/** Statuses during which the family has Pro (past_due: Stripe is retrying the card). */
export const LIVE = new Set(["active", "trialing", "past_due"]);

/** The fields this code reads from a Stripe subscription (kept small for tests). */
export interface SubscriptionLike {
  status: string;
  created: number;
  cancel_at_period_end: boolean;
  ended_at: number | null;
  items: { data: { current_period_end: number; price: { id: string } }[] };
}

/**
 * Which subscription decides the family's status: a live one if there is
 * one (the latest-ending), otherwise the most recent that ended.
 */
export function pickSubscription(subs: readonly SubscriptionLike[]): ProSubscription | null {
  const periodEnd = (s: SubscriptionLike) =>
    Math.max(0, ...s.items.data.map((i) => i.current_period_end));
  const live = subs.filter((s) => LIVE.has(s.status)).sort((a, b) => periodEnd(b) - periodEnd(a));
  const chosen = live[0] ?? [...subs].sort((a, b) => b.created - a.created)[0];
  if (!chosen) return null;
  const isLive = LIVE.has(chosen.status);
  // An ended subscription counts as having ended when it did, even mid-period.
  const end = isLive ? periodEnd(chosen) : (chosen.ended_at ?? periodEnd(chosen));
  return {
    expiresAt: new Date(end * 1000),
    willRenew:
      chosen.status === "active" || chosen.status === "trialing"
        ? !chosen.cancel_at_period_end
        : false,
    productId: chosen.items.data[0]?.price.id ?? null,
  };
}

const PRICE_CACHE_MS = 10 * 60_000;

export function createStripeBilling(config: StripeConfig, client?: Stripe): Billing {
  const stripe = client ?? new Stripe(config.secretKey, { maxNetworkRetries: 2, timeout: 15_000 });
  const priceFor = (interval: BillingInterval) =>
    interval === "month" ? config.priceMonthly : config.priceYearly;
  let cached: {
    at: number;
    value: { monthly: PriceInfo | null; yearly: PriceInfo | null };
  } | null = null;

  async function price(id: string, interval: BillingInterval): Promise<PriceInfo | null> {
    const p = await stripe.prices.retrieve(id);
    if (p.unit_amount === null || !p.active) return null;
    return { amount: p.unit_amount, currency: p.currency, interval };
  }

  return {
    configured: true,
    async prices() {
      if (cached && Date.now() - cached.at < PRICE_CACHE_MS) return cached.value;
      const value = {
        monthly: await price(config.priceMonthly, "month"),
        yearly: await price(config.priceYearly, "year"),
      };
      cached = { at: Date.now(), value };
      return value;
    },
    async createCustomer({ familyId, familyName, email }) {
      const customer = await stripe.customers.create(
        { name: familyName, ...(email && { email }), metadata: { familyId } },
        // Retries of the same request (network blips) don't make two customers.
        { idempotencyKey: `customer-${familyId}` },
      );
      return customer.id;
    },
    async createCheckout({ customerId, familyId, interval, successUrl, cancelUrl }) {
      const session = await stripe.checkout.sessions.create({
        mode: "subscription",
        customer: customerId,
        client_reference_id: familyId,
        line_items: [{ price: priceFor(interval), quantity: 1 }],
        subscription_data: { metadata: { familyId } },
        allow_promotion_codes: true,
        // A promotion code that makes it free shouldn't ask for a card.
        payment_method_collection: "if_required",
        success_url: successUrl,
        cancel_url: cancelUrl,
      });
      if (!session.url) throw new Error("Stripe returned a Checkout session without a URL");
      return session.url;
    },
    async createPortal({ customerId, returnUrl }) {
      const session = await stripe.billingPortal.sessions.create({
        customer: customerId,
        return_url: returnUrl,
        ...(config.portalConfiguration && { configuration: config.portalConfiguration }),
      });
      return session.url;
    },
    async subscription(customerId) {
      const list = await stripe.subscriptions.list({
        customer: customerId,
        status: "all",
        limit: 20,
      });
      return pickSubscription(list.data as unknown as SubscriptionLike[]);
    },
    readWebhook(rawBody, signature) {
      const event = stripe.webhooks.constructEvent(rawBody, signature, config.webhookSecret);
      const object = event.data.object as { customer?: string | { id: string } | null };
      const customer = object.customer;
      return {
        type: event.type,
        customerId: typeof customer === "string" ? customer : (customer?.id ?? null),
      };
    },
  };
}

/** No Stripe settings (development): nothing is for sale; trials still work. */
export const unconfiguredBilling: Billing = {
  configured: false,
  prices: () => Promise.resolve({ monthly: null, yearly: null }),
  createCustomer: () => Promise.reject(new Error("Billing isn't set up")),
  createCheckout: () => Promise.reject(new Error("Billing isn't set up")),
  createPortal: () => Promise.reject(new Error("Billing isn't set up")),
  subscription: () => Promise.resolve(null),
  readWebhook: () => {
    throw new Error("Billing isn't set up");
  },
};
