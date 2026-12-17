/**
 * In-memory FocusBilling for tests. Tests set subscriptions by customer id
 * and read back what the API asked Stripe to do. Webhooks count as signed
 * when the signature is FAKE_WEBHOOK_SIGNATURE (as Family's fake); the body
 * is the event JSON.
 */
import type { FocusPriceIds } from "@trevana/focus-domain";
import type { FocusBilling } from "../lib/billing/focus.js";
import type { ProSubscription } from "../lib/billing/types.js";
import { FAKE_WEBHOOK_SIGNATURE } from "./fakeBilling.js";

export const FAKE_FOCUS_PRICES: FocusPriceIds = {
  BASIC: { month: "price_basic_m", year: "price_basic_y" },
  SILVER: { month: "price_silver_m", year: "price_silver_y" },
  GOLD: { month: "price_gold_m", year: "price_gold_y" },
};

export interface FakeFocusBilling extends FocusBilling {
  subscriptions: Map<string, ProSubscription>;
  customers: { id: string; userId: string; name: string; email: string | null }[];
  checkouts: { customerId: string; userId: string; priceId: string; successUrl: string }[];
  changes: { customerId: string; priceId: string }[];
  reset(): void;
}

export function createFakeFocusBilling(): FakeFocusBilling {
  const subscriptions = new Map<string, ProSubscription>();
  const customers: FakeFocusBilling["customers"] = [];
  const checkouts: FakeFocusBilling["checkouts"] = [];
  const changes: FakeFocusBilling["changes"] = [];
  const price = (amount: number, interval: "month" | "year") => ({
    amount,
    currency: "usd",
    interval,
  });
  return {
    configured: true,
    priceIds: FAKE_FOCUS_PRICES,
    subscriptions,
    customers,
    checkouts,
    changes,
    reset() {
      subscriptions.clear();
      customers.length = 0;
      checkouts.length = 0;
      changes.length = 0;
    },
    prices: () =>
      Promise.resolve({
        BASIC: { month: price(399, "month"), year: price(2999, "year") },
        SILVER: { month: price(699, "month"), year: price(5499, "year") },
        GOLD: { month: price(999, "month"), year: price(7999, "year") },
      }),
    createCustomer(input) {
      const id = `cus_focus${customers.length + 1}`;
      customers.push({ id, ...input });
      return Promise.resolve(id);
    },
    createCheckout(input) {
      checkouts.push(input);
      return Promise.resolve(`https://checkout.stripe.test/c/${input.customerId}/${input.priceId}`);
    },
    createPortal({ customerId }) {
      return Promise.resolve(`https://billing.stripe.test/p/${customerId}`);
    },
    subscription(customerId) {
      return Promise.resolve(subscriptions.get(customerId) ?? null);
    },
    changePrice(customerId, priceId) {
      const sub = subscriptions.get(customerId);
      // (The fake has no clock: any stored subscription counts as live.)
      if (!sub) return Promise.resolve(false);
      changes.push({ customerId, priceId });
      subscriptions.set(customerId, { ...sub, productId: priceId, willRenew: true });
      return Promise.resolve(true);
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
