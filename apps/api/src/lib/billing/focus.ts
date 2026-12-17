/**
 * Selling Trevana Focus's plans (Basic, Silver, Gold; monthly or yearly)
 * with Stripe. Same Stripe account and secret key as Family's Pro (stripe.ts),
 * but its own prices, customers (one per person: FocusProfile.billingCustomerId),
 * webhook endpoint and signing secret, and billing-portal configuration, so
 * neither app's customers ever see the other's products.
 *
 * As with Family, a webhook only says *which* customer changed; the API then
 * asks Stripe (subscription below) for the truth.
 */
import type { BillingInterval, FocusPlanTier, FocusPriceIds } from "@trevana/focus-domain";
import { BILLING_INTERVALS, FOCUS_PLAN_TIERS } from "@trevana/focus-domain";
import Stripe from "stripe";
import { LIVE, type SubscriptionLike, pickSubscription } from "./stripe.js";
import type { BillingEvent, PriceInfo, ProSubscription } from "./types.js";

export type FocusPrices = Record<FocusPlanTier, Record<BillingInterval, PriceInfo | null>>;

export interface FocusBilling {
  /** Whether Focus's Stripe settings are present. Without them nothing is for sale. */
  readonly configured: boolean;
  /** The six Price ids (empty strings when not configured). */
  readonly priceIds: FocusPriceIds;
  prices(): Promise<FocusPrices>;
  createCustomer(input: { userId: string; name: string; email: string | null }): Promise<string>;
  /** A Stripe Checkout page for a subscription to one price; returns its URL. */
  createCheckout(input: {
    customerId: string;
    userId: string;
    priceId: string;
    successUrl: string;
    cancelUrl: string;
  }): Promise<string>;
  /** Stripe's billing portal (card, invoices, cancel; Focus's own configuration). */
  createPortal(input: { customerId: string; returnUrl: string }): Promise<string>;
  /** The customer's current (or most recent) subscription, or null if never subscribed. */
  subscription(customerId: string): Promise<ProSubscription | null>;
  /**
   * Moves the customer's live subscription to another price (a bigger or
   * smaller plan, or monthly ↔ yearly), charging or crediting the difference
   * now, and un-cancels it. False when there's no live subscription.
   */
  changePrice(customerId: string, priceId: string): Promise<boolean>;
  /** Checks Stripe's signature (Focus's endpoint secret) over the raw body. Throws if it doesn't match. */
  readWebhook(rawBody: string, signature: string): BillingEvent;
}

export interface FocusStripeConfig {
  secretKey: string;
  webhookSecret: string;
  portalConfiguration: string;
  prices: FocusPriceIds;
}

const PRICE_CACHE_MS = 10 * 60_000;

/** The live subscription that decides the plan (the latest-ending), as pickSubscription chooses it. */
function liveSubscription<T extends SubscriptionLike>(subs: readonly T[]): T | null {
  const periodEnd = (s: SubscriptionLike) =>
    Math.max(0, ...s.items.data.map((i) => i.current_period_end));
  return (
    [...subs].filter((s) => LIVE.has(s.status)).sort((a, b) => periodEnd(b) - periodEnd(a))[0] ??
    null
  );
}

export function createFocusStripeBilling(config: FocusStripeConfig, client?: Stripe): FocusBilling {
  const stripe = client ?? new Stripe(config.secretKey, { maxNetworkRetries: 2, timeout: 15_000 });
  let cached: { at: number; value: FocusPrices } | null = null;

  async function price(id: string): Promise<PriceInfo | null> {
    const p = await stripe.prices.retrieve(id);
    if (p.unit_amount === null || !p.active) return null;
    const interval = p.recurring?.interval === "year" ? "year" : "month";
    return { amount: p.unit_amount, currency: p.currency, interval };
  }

  async function list(customerId: string) {
    const subs = await stripe.subscriptions.list({
      customer: customerId,
      status: "all",
      limit: 20,
    });
    return subs.data;
  }

  return {
    configured: true,
    priceIds: config.prices,
    async prices() {
      if (cached && Date.now() - cached.at < PRICE_CACHE_MS) return cached.value;
      const value = {} as FocusPrices;
      for (const tier of FOCUS_PLAN_TIERS) {
        value[tier] = { month: null, year: null };
        for (const interval of BILLING_INTERVALS) {
          value[tier][interval] = await price(config.prices[tier][interval]);
        }
      }
      cached = { at: Date.now(), value };
      return value;
    },
    async createCustomer({ userId, name, email }) {
      const customer = await stripe.customers.create(
        { name, ...(email && { email }), metadata: { userId, app: "focus" } },
        // Retries of the same request (network blips) don't make two customers.
        { idempotencyKey: `focus-customer-${userId}` },
      );
      return customer.id;
    },
    async createCheckout({ customerId, userId, priceId, successUrl, cancelUrl }) {
      const session = await stripe.checkout.sessions.create({
        mode: "subscription",
        customer: customerId,
        client_reference_id: userId,
        line_items: [{ price: priceId, quantity: 1 }],
        subscription_data: { metadata: { userId, app: "focus" } },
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
        configuration: config.portalConfiguration,
        return_url: returnUrl,
      });
      return session.url;
    },
    async subscription(customerId) {
      return pickSubscription((await list(customerId)) as unknown as SubscriptionLike[]);
    },
    async changePrice(customerId, priceId) {
      const live = liveSubscription(await list(customerId));
      const item = live?.items.data[0];
      if (!live || !item) return false;
      // No idempotency key: a repeat with the same price changes nothing, and a
      // key would replay an older change (Basic → Gold → Basic within a day).
      await stripe.subscriptions.update(live.id, {
        items: [{ id: item.id, price: priceId }],
        // Charge (or credit) the difference now, not on the next invoice.
        proration_behavior: "always_invoice",
        // Choosing a plan after cancelling means "keep going".
        cancel_at_period_end: false,
      });
      return true;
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

const NO_PRICES: FocusPriceIds = {
  BASIC: { month: "", year: "" },
  SILVER: { month: "", year: "" },
  GOLD: { month: "", year: "" },
};

/** No Focus Stripe settings: nothing is for sale; trials and gift codes still work. */
export const unconfiguredFocusBilling: FocusBilling = {
  configured: false,
  priceIds: NO_PRICES,
  prices: () =>
    Promise.resolve({
      BASIC: { month: null, year: null },
      SILVER: { month: null, year: null },
      GOLD: { month: null, year: null },
    }),
  createCustomer: () => Promise.reject(new Error("Focus billing isn't set up")),
  createCheckout: () => Promise.reject(new Error("Focus billing isn't set up")),
  createPortal: () => Promise.reject(new Error("Focus billing isn't set up")),
  subscription: () => Promise.resolve(null),
  changePrice: () => Promise.reject(new Error("Focus billing isn't set up")),
  readWebhook: () => {
    throw new Error("Focus billing isn't set up");
  },
};

/**
 * The billing-portal configuration for Focus (`pnpm stripe:focus-portal`):
 * update the card, see invoices, cancel at the end of the period. Plan
 * changes happen in the app, so the portal never lists products (and can't
 * offer Family's).
 */
export async function createFocusPortalConfiguration(
  secretKey: string,
  urls: { privacyUrl: string; termsUrl: string; returnUrl: string },
): Promise<string> {
  const stripe = new Stripe(secretKey);
  const configuration = await stripe.billingPortal.configurations.create({
    name: "Trevana Focus",
    business_profile: {
      headline: "Trevana Focus: your plan and billing",
      privacy_policy_url: urls.privacyUrl,
      terms_of_service_url: urls.termsUrl,
    },
    default_return_url: urls.returnUrl,
    features: {
      customer_update: { enabled: true, allowed_updates: ["email", "name", "address"] },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: { enabled: true, mode: "at_period_end" },
      subscription_update: { enabled: false },
    },
  });
  return configuration.id;
}
