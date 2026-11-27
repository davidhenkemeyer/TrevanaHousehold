import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { type SubscriptionLike, createStripeBilling, pickSubscription } from "./stripe.js";

const DAY = 86_400;
const NOW = 1_795_000_000; // seconds

function sub(overrides: Partial<SubscriptionLike> & { end?: number }): SubscriptionLike {
  const { end = NOW + 30 * DAY, ...rest } = overrides;
  return {
    status: "active",
    created: NOW - 10 * DAY,
    cancel_at_period_end: false,
    ended_at: null,
    items: { data: [{ current_period_end: end, price: { id: "price_monthly" } }] },
    ...rest,
  };
}

describe("which Stripe subscription decides the plan", () => {
  it("is none when they never subscribed", () => {
    expect(pickSubscription([])).toBeNull();
  });

  it("renews an active one, and stops renewing once cancelled", () => {
    expect(pickSubscription([sub({})])).toEqual({
      expiresAt: new Date((NOW + 30 * DAY) * 1000),
      willRenew: true,
      productId: "price_monthly",
    });
    expect(pickSubscription([sub({ cancel_at_period_end: true })])?.willRenew).toBe(false);
  });

  it("keeps Pro while a failed card is retried, without promising renewal", () => {
    const picked = pickSubscription([sub({ status: "past_due" })]);
    expect(picked?.expiresAt.getTime()).toBeGreaterThan(NOW * 1000);
    expect(picked?.willRenew).toBe(false);
  });

  it("prefers a live subscription over older ended ones", () => {
    const ended = sub({ status: "canceled", created: NOW - 400 * DAY, ended_at: NOW - 300 * DAY });
    const live = sub({
      end: NOW + 365 * DAY,
      items: { data: [{ current_period_end: NOW + 365 * DAY, price: { id: "price_yearly" } }] },
    });
    expect(pickSubscription([ended, live])?.productId).toBe("price_yearly");
  });

  it("ends when it ended, even mid-period (a refund or immediate cancel)", () => {
    const picked = pickSubscription([sub({ status: "canceled", ended_at: NOW - DAY })]);
    expect(picked).toEqual({
      expiresAt: new Date((NOW - DAY) * 1000),
      willRenew: false,
      productId: "price_monthly",
    });
  });
});

describe("Stripe webhooks (real signature checks, no network)", () => {
  const config = {
    secretKey: "sk_test_unused",
    webhookSecret: "whsec_test_secret",
    priceMonthly: "price_monthly",
    priceYearly: "price_yearly",
  };
  const stripe = new Stripe(config.secretKey);
  const billing = createStripeBilling(config, stripe);
  const payload = JSON.stringify({
    id: "evt_1",
    object: "event",
    type: "customer.subscription.updated",
    data: { object: { id: "sub_1", object: "subscription", customer: "cus_123" } },
  });

  it("reads who changed from a correctly signed event", () => {
    const signature = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: config.webhookSecret,
    });
    expect(billing.readWebhook(payload, signature)).toEqual({
      type: "customer.subscription.updated",
      customerId: "cus_123",
    });
  });

  it("refuses a wrong secret or a changed body", () => {
    const wrong = stripe.webhooks.generateTestHeaderString({ payload, secret: "whsec_other" });
    expect(() => billing.readWebhook(payload, wrong)).toThrow();
    const signature = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: config.webhookSecret,
    });
    expect(() => billing.readWebhook(payload.replace("cus_123", "cus_999"), signature)).toThrow();
  });
});
