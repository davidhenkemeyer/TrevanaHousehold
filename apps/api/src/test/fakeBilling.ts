/**
 * In-memory Billing for tests. Tests set subscriptions by customer id and
 * read back what the API asked Stripe to do. Webhooks count as signed when
 * the signature is FAKE_WEBHOOK_SIGNATURE; the body is the event JSON.
 */
import type { Billing, BillingInterval, ProSubscription } from "../lib/billing/types.js";

export const FAKE_WEBHOOK_SIGNATURE = "t=1,v1=fake-signature";

export interface FakeBilling extends Billing {
  subscriptions: Map<string, ProSubscription>;
  customers: { id: string; familyId: string; familyName: string; email: string | null }[];
  checkouts: {
    customerId: string;
    familyId: string;
    interval: BillingInterval;
    successUrl: string;
  }[];
  /** Customer ids looked up, in order. */
  lookups: string[];
  reset(): void;
}

export function createFakeBilling(): FakeBilling {
  const subscriptions = new Map<string, ProSubscription>();
  const customers: FakeBilling["customers"] = [];
  const checkouts: FakeBilling["checkouts"] = [];
  const lookups: string[] = [];
  return {
    configured: true,
    subscriptions,
    customers,
    checkouts,
    lookups,
    reset() {
      subscriptions.clear();
      customers.length = 0;
      checkouts.length = 0;
      lookups.length = 0;
    },
    prices: () =>
      Promise.resolve({
        monthly: { amount: 499, currency: "usd", interval: "month" },
        yearly: { amount: 3499, currency: "usd", interval: "year" },
      }),
    createCustomer(input) {
      const id = `cus_test${customers.length + 1}`;
      customers.push({ id, ...input });
      return Promise.resolve(id);
    },
    createCheckout(input) {
      checkouts.push(input);
      return Promise.resolve(
        `https://checkout.stripe.test/c/${input.customerId}/${input.interval}`,
      );
    },
    createPortal({ customerId }) {
      return Promise.resolve(`https://billing.stripe.test/p/${customerId}`);
    },
    subscription(customerId) {
      lookups.push(customerId);
      return Promise.resolve(subscriptions.get(customerId) ?? null);
    },
    readWebhook(rawBody, signature) {
      if (signature !== FAKE_WEBHOOK_SIGNATURE) throw new Error("No signatures found matching");
      const event = JSON.parse(rawBody) as {
        type: string;
        data: { object: { customer?: string | null } };
      };
      return { type: event.type, customerId: event.data.object.customer ?? null };
    },
  };
}
