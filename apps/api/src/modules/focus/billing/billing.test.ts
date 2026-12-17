import type { FocusPlanDto, FocusToday, GoalDto, GoalList } from "@trevana/focus-contracts";
import { describe, expect, it } from "vitest";
import { unconfiguredFocusBilling } from "../../../lib/billing/focus.js";
import { FAKE_WEBHOOK_SIGNATURE } from "../../../test/fakeBilling.js";
import { FAKE_FOCUS_PRICES } from "../../../test/fakeFocusBilling.js";
import { T0, type Session, days, useTestApp } from "../../../test/harness.js";
import { createFocusGiftCode, prices, redeemFocusGiftCode, startCheckout } from "./service.js";

// The test clock starts at T0: Tuesday 2026-11-10, 06:00 in Chicago.
const TODAY = "2026-11-10";
const at = (n: number) => new Date(T0.getTime() + days(n));

describe("Trevana Focus's plans and billing", () => {
  const t = useTestApp();

  async function start(): Promise<Session> {
    const person = await t.signup({ displayName: "Sam Lee" });
    const res = await t.request("PATCH", "/v1/focus/profile", {
      session: person,
      body: { timeZone: "America/Chicago", ageConfirmed: true },
    });
    expect(res.statusCode).toBe(200);
    return person;
  }

  /** A daily habit with one daily step (so it's always on Today). */
  async function goal(session: Session, title: string): Promise<GoalDto> {
    const res = await t.request("POST", "/v1/focus/goals", {
      session,
      body: {
        title,
        shape: "DAILY",
        unit: "days",
        startValue: null,
        targetValue: null,
        startDate: TODAY,
        endDate: null,
        planItems: [
          {
            title: `${title}: do it`,
            recurrence: { freq: "DAILY", startDate: TODAY },
            isKey: true,
            countsToward: true,
          },
        ],
      },
    });
    expect(res.statusCode, res.body).toBe(201);
    return res.json<GoalDto>();
  }

  const plan = async (session: Session) =>
    (await t.request("GET", "/v1/focus/goals", { session })).json<GoalList>().plan;

  const endTrial = (session: Session) =>
    t.db.focusProfile.update({
      where: { userId: session.user.id },
      data: { trialEndsAt: t.deps().now() },
    });

  const webhook = (customer: string | null, signature = FAKE_WEBHOOK_SIGNATURE) =>
    t.app.inject({
      method: "POST",
      url: "/v1/focus/billing/stripe",
      headers: { "content-type": "application/json", "stripe-signature": signature },
      payload: JSON.stringify({
        type: "customer.subscription.updated",
        data: { object: { customer } },
      }),
    });

  it("sells a plan through Checkout, and the webhook brings it in", async () => {
    const person = await start();
    const checkout = await t.request("POST", "/v1/focus/billing/checkout", {
      session: person,
      body: { tier: "SILVER", interval: "year" },
    });
    expect(checkout.statusCode, checkout.body).toBe(200);
    expect(checkout.json().url).toContain("price_silver_y");
    // Leaving Checkout and coming back reuses the same Stripe customer.
    await t.request("POST", "/v1/focus/billing/checkout", {
      session: person,
      body: { tier: "GOLD", interval: "month" },
    });
    expect(t.focusBilling.customers).toHaveLength(1);
    const customer = t.focusBilling.customers[0]!;
    expect(customer).toMatchObject({ userId: person.user.id, name: "Sam Lee" });

    // Stripe: paid. The webhook only says whom to look up.
    t.focusBilling.subscriptions.set(customer.id, {
      expiresAt: at(365),
      willRenew: true,
      productId: FAKE_FOCUS_PRICES.SILVER.year,
    });
    expect((await webhook(customer.id)).json()).toEqual({ synced: 1 });
    await endTrial(person);
    expect(await plan(person)).toMatchObject({
      tier: "SILVER",
      reason: "SUBSCRIPTION",
      maxActiveGoals: 3,
      coachAllowanceCents: 500,
      paid: { tier: "SILVER", interval: "year", willRenew: true },
    });

    // Already paying: choose a different plan by switching instead.
    const again = await t.request("POST", "/v1/focus/billing/checkout", {
      session: person,
      body: { tier: "GOLD", interval: "year" },
    });
    expect(again.statusCode).toBe(409);
    expect(again.json().error.code).toBe("ALREADY_SUBSCRIBED");

    // The portal opens for the same customer.
    const portal = await t.request("POST", "/v1/focus/billing/portal", { session: person });
    expect(portal.json().url).toContain(customer.id);
  });

  it("switches plans in the app, and keeps the trial's Gold while it runs", async () => {
    const person = await start();
    await t.request("POST", "/v1/focus/billing/checkout", {
      session: person,
      body: { tier: "BASIC", interval: "month" },
    });
    const customer = t.focusBilling.customers[0]!.id;
    t.focusBilling.subscriptions.set(customer, {
      expiresAt: at(30),
      willRenew: true,
      productId: FAKE_FOCUS_PRICES.BASIC.month,
    });
    const refreshed = await t.request("POST", "/v1/focus/billing/refresh", { session: person });
    // Buying Basic during the Gold trial doesn't cut the trial short.
    expect(refreshed.json<FocusPlanDto>()).toMatchObject({
      tier: "GOLD",
      reason: "TRIAL",
      paid: { tier: "BASIC", interval: "month" },
    });

    const change = await t.request("POST", "/v1/focus/billing/change", {
      session: person,
      body: { tier: "GOLD", interval: "year" },
    });
    expect(change.statusCode, change.body).toBe(200);
    expect(t.focusBilling.changes).toEqual([
      { customerId: customer, priceId: FAKE_FOCUS_PRICES.GOLD.year },
    ]);
    expect(change.json<FocusPlanDto>().paid).toMatchObject({ tier: "GOLD", interval: "year" });

    // Someone who never paid has nothing to switch.
    const other = await start();
    const none = await t.request("POST", "/v1/focus/billing/change", {
      session: other,
      body: { tier: "GOLD", interval: "year" },
    });
    expect(none.statusCode).toBe(404);
    expect(none.json().error.code).toBe("NO_SUBSCRIPTION");
  });

  it("treats a price that isn't Focus's as no plan", async () => {
    const person = await start();
    await t.request("POST", "/v1/focus/billing/checkout", {
      session: person,
      body: { tier: "BASIC", interval: "month" },
    });
    const customer = t.focusBilling.customers[0]!.id;
    t.focusBilling.subscriptions.set(customer, {
      expiresAt: at(30),
      willRenew: true,
      productId: "price_something_else",
    });
    await webhook(customer);
    await endTrial(person);
    expect(await plan(person)).toMatchObject({ tier: null, paid: null });
  });

  it("pauses the newest goals over the limit, and never deletes anything", async () => {
    const person = await start();
    const first = await goal(person, "Read");
    const second = await goal(person, "Walk");
    const third = await goal(person, "Meditate");

    // The Gold trial ends with a Basic plan: one goal stays live.
    await t.request("POST", "/v1/focus/billing/checkout", {
      session: person,
      body: { tier: "BASIC", interval: "month" },
    });
    const customer = t.focusBilling.customers[0]!.id;
    t.focusBilling.subscriptions.set(customer, {
      expiresAt: at(30),
      willRenew: false,
      productId: FAKE_FOCUS_PRICES.BASIC.month,
    });
    await webhook(customer);
    await endTrial(person);

    const list = (await t.request("GET", "/v1/focus/goals", { session: person })).json<GoalList>();
    expect(list.plan).toMatchObject({ tier: "BASIC", goalsPausedByPlan: 2 });
    expect(list.goals.map((g) => [g.title, g.status, g.pausedByPlan])).toEqual([
      ["Read", "ACTIVE", false],
      ["Walk", "ACTIVE", true],
      ["Meditate", "ACTIVE", true],
    ]);
    const today = (
      await t.request("GET", "/v1/focus/today", { session: person })
    ).json<FocusToday>();
    expect(today.goals.map((g) => g.title)).toEqual(["Read"]);

    // No check-offs on a paused goal.
    const step = (g: GoalDto) => ({ planItemId: g.planItems[0]!.id, date: TODAY });
    const refused = await t.request("POST", "/v1/focus/check-ins", {
      session: person,
      body: step(second),
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.code).toBe("GOAL_PAUSED_BY_PLAN");

    // Pausing the live goal lets the next one through (how you swap).
    await t.request("POST", `/v1/focus/goals/${first.id}/actions`, {
      session: person,
      body: { action: "pause", version: first.version },
    });
    const swapped = (
      await t.request("GET", "/v1/focus/goals", { session: person })
    ).json<GoalList>();
    expect(swapped.goals.find((g) => g.id === second.id)?.pausedByPlan).toBe(false);
    expect(
      (await t.request("POST", "/v1/focus/check-ins", { session: person, body: step(second) }))
        .statusCode,
    ).toBe(200);

    // The plan ends (cancelled, period over): everything pauses, nothing is gone.
    t.advance(days(31));
    const session = await t.refresh(person);
    const after = (await t.request("GET", "/v1/focus/goals", { session })).json<GoalList>();
    expect(after.plan).toMatchObject({ tier: null, goalsPausedByPlan: 2 });
    expect(after.goals).toHaveLength(3);
    expect(after.goals.filter((g) => g.status === "ACTIVE").every((g) => g.pausedByPlan)).toBe(
      true,
    );
    expect(third.id).toBeDefined();
  });

  it("gives a plan with a gift code: stacked after the trial, once per person", async () => {
    const code = await createFocusGiftCode(t.deps(), {
      tier: "SILVER",
      days: 60,
      uses: 1,
      expiresAt: null,
      note: "Beta testers",
    });
    expect(code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    const person = await start();
    const redeem = (session: Session, value = code) =>
      t.request("POST", "/v1/focus/billing/redeem", { session, body: { code: value } });

    const res = await redeem(person, code.toLowerCase().replace(/-/g, " "));
    expect(res.statusCode, res.body).toBe(200);
    // The trial runs 30 days; the gift's 60 start after it.
    expect(res.json<FocusPlanDto>().gift).toEqual({
      tier: "SILVER",
      endsAt: at(90).toISOString(),
    });
    expect((await redeem(person)).json().error.code).toBe("GIFT_ALREADY_USED");
    expect((await redeem(await start())).json().error.code).toBe("GIFT_CODE_USED_UP");
    expect((await redeem(person, "NOPE-NOPE-NOPE")).json().error.code).toBe("INVALID_GIFT_CODE");

    await endTrial(person);
    expect(await plan(person)).toMatchObject({ tier: "SILVER", reason: "GIFT", maxActiveGoals: 3 });
  });

  it("checks webhook signatures, and ignores customers that aren't Focus's", async () => {
    expect((await webhook("cus_x", "t=1,v1=forged")).statusCode).toBe(400);
    expect((await webhook("cus_family_only")).json()).toEqual({ synced: 0 });
    expect((await webhook(null)).json()).toEqual({ synced: 0 });
  });

  it("sells nothing without Stripe's settings, but gift codes still work", async () => {
    const person = await start();
    const deps = { ...t.deps(), focusBilling: unconfiguredFocusBilling };
    expect((await prices(deps)).available).toBe(false);
    await expect(
      startCheckout(deps, person.user.id, { tier: "BASIC", interval: "month" }),
    ).rejects.toMatchObject({ code: "BILLING_NOT_CONFIGURED" });
    const code = await createFocusGiftCode(deps, {
      tier: "GOLD",
      days: 10,
      uses: 5,
      expiresAt: null,
      note: "",
    });
    const plan = await redeemFocusGiftCode(deps, person.user.id, code.replace(/-/g, ""));
    expect(plan.gift?.tier).toBe("GOLD");
  });
});
