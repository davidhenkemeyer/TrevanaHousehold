/**
 * Selling Pro, behind an interface so the API stays testable: the real one
 * is Stripe (stripe.ts), tests use an in-memory fake (test/fakeBilling.ts).
 * Each family is one Stripe customer (Family.billingCustomerId).
 */
export type BillingInterval = "month" | "year";

export interface PriceInfo {
  /** In the currency's smallest unit (cents). */
  amount: number;
  currency: string;
  interval: BillingInterval;
}

/** A customer's Pro subscription as Stripe reports it. */
export interface ProSubscription {
  /** End of the paid period (in the past once it has ended). */
  expiresAt: Date;
  /** False once cancelled (it still runs to expiresAt) or a payment is failing. */
  willRenew: boolean;
  /** The Stripe price id. */
  productId: string | null;
}

/** What a verified webhook says: only *whom* to look up. */
export interface BillingEvent {
  type: string;
  customerId: string | null;
}

export interface Billing {
  /** Whether Stripe is set up. Without it nothing is for sale (trials still work). */
  readonly configured: boolean;
  prices(): Promise<{ monthly: PriceInfo | null; yearly: PriceInfo | null }>;
  createCustomer(input: {
    familyId: string;
    familyName: string;
    email: string | null;
  }): Promise<string>;
  /** A Stripe Checkout page for a subscription; returns its URL. */
  createCheckout(input: {
    customerId: string;
    familyId: string;
    interval: BillingInterval;
    successUrl: string;
    cancelUrl: string;
  }): Promise<string>;
  /** Stripe's billing portal (change plan, card, cancel); returns its URL. */
  createPortal(input: { customerId: string; returnUrl: string }): Promise<string>;
  /** The customer's current (or most recent) subscription, or null if never subscribed. */
  subscription(customerId: string): Promise<ProSubscription | null>;
  /** Checks Stripe's signature over the raw body. Throws if it doesn't match. */
  readWebhook(rawBody: string, signature: string): BillingEvent;
}
