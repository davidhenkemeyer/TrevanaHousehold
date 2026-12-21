/**
 * Sets up a Stripe account for selling Trevana (`pnpm --filter @trevana/api
 * stripe:setup`): Family's Pro product and prices, Focus's three plans, a
 * webhook endpoint for each app, and a billing-portal configuration for
 * each. Run it once with a test key, then once with the live key.
 *
 * Safe to run again: prices are found by their lookup keys, products,
 * portals and webhooks by their `trevana` metadata or address, and anything
 * already there is reused (portals are updated to match). Stripe prices
 * can't change their amount, so a price whose amount differs is reported,
 * never replaced.
 *
 * It returns the settings to give the API. A webhook's signing secret is
 * only readable when the webhook is created, so for an existing one it says
 * where to find it instead.
 */
import { FOCUS_LIST_PRICES, FOCUS_PLAN_TIERS, type FocusPlanTier } from "@trevana/focus-domain";
import type Stripe from "stripe";

/** Family's Pro prices in US cents (the landing page shows the same: apps/web content.ts). */
export const FAMILY_PRO_PRICES = { monthly: 499, yearly: 3499 } as const;

/** The events both webhooks listen to (the handlers only read which customer changed). */
export const WEBHOOK_EVENTS = [
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.paid",
  "invoice.payment_failed",
] as const;

export interface SetupUrls {
  /** Family's web app (privacy policy and terms live there). */
  appUrl: string;
  focusAppUrl: string;
  /** The API. Webhooks are only made for an https address (locally, use `stripe listen`). */
  apiUrl: string;
}

export interface SetupResult {
  /** Settings for the API, in the order to set them. */
  settings: { name: string; value: string }[];
  /** What happened, a line each, for the person running it. */
  notes: string[];
}

type Interval = "month" | "year";

interface PriceSpec {
  lookupKey: string;
  amount: number;
  interval: Interval;
  setting: string;
}

interface ProductSpec {
  /** The `trevana` metadata value that finds the product again. */
  key: string;
  name: string;
  prices: PriceSpec[];
}

const tierName = (tier: FocusPlanTier) => tier.charAt(0) + tier.slice(1).toLowerCase();

/** Everything for sale, as Stripe products and prices. */
export function productSpecs(): ProductSpec[] {
  const family: ProductSpec = {
    key: "family-pro",
    name: "Trevana Pro",
    prices: [
      {
        lookupKey: "trevana_family_pro_monthly",
        amount: FAMILY_PRO_PRICES.monthly,
        interval: "month",
        setting: "STRIPE_PRICE_MONTHLY",
      },
      {
        lookupKey: "trevana_family_pro_yearly",
        amount: FAMILY_PRO_PRICES.yearly,
        interval: "year",
        setting: "STRIPE_PRICE_YEARLY",
      },
    ],
  };
  const focus = FOCUS_PLAN_TIERS.map((tier): ProductSpec => ({
    key: `focus-${tier.toLowerCase()}`,
    name: `Trevana Focus ${tierName(tier)}`,
    prices: [
      {
        lookupKey: `trevana_focus_${tier.toLowerCase()}_monthly`,
        amount: FOCUS_LIST_PRICES[tier].monthly,
        interval: "month",
        setting: `STRIPE_FOCUS_PRICE_${tier}_MONTHLY`,
      },
      {
        lookupKey: `trevana_focus_${tier.toLowerCase()}_yearly`,
        amount: FOCUS_LIST_PRICES[tier].yearly,
        interval: "year",
        setting: `STRIPE_FOCUS_PRICE_${tier}_YEARLY`,
      },
    ],
  }));
  return [family, ...focus];
}

const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export async function setUpStripe(stripe: Stripe, urls: SetupUrls): Promise<SetupResult> {
  const settings: SetupResult["settings"] = [];
  const notes: string[] = [];
  const set = (name: string, value: string) => settings.push({ name, value });

  // Products and prices.
  const products = await listAll((after) =>
    stripe.products.list({ limit: 100, ...(after && { starting_after: after }) }),
  );
  const specs = productSpecs();
  const lookupKeys = specs.flatMap((p) => p.prices.map((price) => price.lookupKey));
  const existingPrices = new Map<string, Stripe.Price>();
  // Stripe takes at most 10 lookup keys a request.
  for (let i = 0; i < lookupKeys.length; i += 10) {
    const page = await stripe.prices.list({
      lookup_keys: lookupKeys.slice(i, i + 10),
      active: true,
      limit: 100,
    });
    for (const price of page.data)
      if (price.lookup_key) existingPrices.set(price.lookup_key, price);
  }

  const productIds = new Map<string, string>();
  const priceIds = new Map<string, string>();
  for (const spec of specs) {
    let product = products.find((p) => p.metadata?.trevana === spec.key && p.active);
    if (product) {
      notes.push(`Product "${spec.name}": already there.`);
    } else {
      product = await stripe.products.create({ name: spec.name, metadata: { trevana: spec.key } });
      notes.push(`Product "${spec.name}": created.`);
    }
    productIds.set(spec.key, product.id);

    for (const want of spec.prices) {
      const found = existingPrices.get(want.lookupKey);
      if (found) {
        if (found.unit_amount !== want.amount || found.recurring?.interval !== want.interval) {
          notes.push(
            `  ${want.lookupKey}: KEPT, but it's ${dollars(found.unit_amount ?? 0)}/${found.recurring?.interval}, ` +
              `not ${dollars(want.amount)}/${want.interval}. To change it, archive it in Stripe and run this again.`,
          );
        } else {
          notes.push(`  ${dollars(want.amount)} a ${want.interval}: already there.`);
        }
        priceIds.set(want.lookupKey, found.id);
      } else {
        const price = await stripe.prices.create({
          product: product.id,
          currency: "usd",
          unit_amount: want.amount,
          recurring: { interval: want.interval },
          lookup_key: want.lookupKey,
          // A price archived earlier keeps its lookup key; take it over.
          transfer_lookup_key: true,
        });
        notes.push(`  ${dollars(want.amount)} a ${want.interval}: created.`);
        priceIds.set(want.lookupKey, price.id);
      }
      set(want.setting, priceIds.get(want.lookupKey)!);
    }
  }

  // Webhooks: one per app, each with its own signing secret.
  const webhooks = [
    { setting: "STRIPE_WEBHOOK_SECRET", url: `${urls.apiUrl}/v1/billing/stripe`, app: "Family" },
    {
      setting: "STRIPE_FOCUS_WEBHOOK_SECRET",
      url: `${urls.apiUrl}/v1/focus/billing/stripe`,
      app: "Focus",
    },
  ];
  if (!urls.apiUrl.startsWith("https://")) {
    notes.push(
      `Webhooks: skipped (${urls.apiUrl} isn't https, so Stripe can't reach it). ` +
        "Locally, `stripe listen --forward-to <url>` prints a signing secret to use instead.",
    );
  } else {
    const endpoints = await listAll((after) =>
      stripe.webhookEndpoints.list({ limit: 100, ...(after && { starting_after: after }) }),
    );
    for (const hook of webhooks) {
      const existing = endpoints.find((e) => e.url === hook.url);
      if (existing) {
        const missing = WEBHOOK_EVENTS.filter(
          (event) =>
            !existing.enabled_events.includes(event) && !existing.enabled_events.includes("*"),
        );
        if (missing.length > 0 || existing.status !== "enabled") {
          await stripe.webhookEndpoints.update(existing.id, {
            enabled_events: [...WEBHOOK_EVENTS],
            disabled: false,
          });
        }
        notes.push(
          `${hook.app} webhook: already there. Its signing secret (${hook.setting}) is ` +
            "in Stripe under Developers > Webhooks; it's unchanged if already set.",
        );
      } else {
        const created = await stripe.webhookEndpoints.create({
          url: hook.url,
          enabled_events: [...WEBHOOK_EVENTS],
          description: `Trevana ${hook.app}`,
          metadata: { trevana: hook.app.toLowerCase() },
        });
        notes.push(`${hook.app} webhook: created.`);
        if (created.secret) set(hook.setting, created.secret);
      }
    }
  }

  // Billing portals: Family's lets people switch between monthly and yearly;
  // Focus's doesn't (switching tiers happens in the app), and neither lists
  // the other app's products.
  const portals = await listAll((after) =>
    stripe.billingPortal.configurations.list({
      limit: 100,
      active: true,
      ...(after && { starting_after: after }),
    }),
  );
  const businessProfile = {
    privacy_policy_url: `${urls.appUrl}/privacy`,
    terms_of_service_url: `${urls.appUrl}/terms`,
  };
  const common = {
    customer_update: { enabled: true, allowed_updates: ["email", "name", "address"] },
    invoice_history: { enabled: true },
    payment_method_update: { enabled: true },
    subscription_cancel: { enabled: true, mode: "at_period_end" },
  } satisfies Omit<Stripe.BillingPortal.ConfigurationCreateParams.Features, "subscription_update">;
  const portalSpecs: {
    key: string;
    setting: string;
    params: Stripe.BillingPortal.ConfigurationCreateParams;
  }[] = [
    {
      key: "family",
      setting: "STRIPE_PORTAL_CONFIG",
      params: {
        name: "Trevana Family",
        business_profile: { headline: "Trevana Pro: your plan and billing", ...businessProfile },
        default_return_url: `${urls.appUrl}/pro`,
        features: {
          ...common,
          subscription_update: {
            enabled: true,
            default_allowed_updates: ["price"],
            proration_behavior: "create_prorations",
            products: [
              {
                product: productIds.get("family-pro")!,
                prices: [
                  priceIds.get("trevana_family_pro_monthly")!,
                  priceIds.get("trevana_family_pro_yearly")!,
                ],
              },
            ],
          },
        },
        metadata: { trevana: "family" },
      },
    },
    {
      key: "focus",
      setting: "STRIPE_FOCUS_PORTAL_CONFIG",
      params: {
        name: "Trevana Focus",
        business_profile: { headline: "Trevana Focus: your plan and billing", ...businessProfile },
        default_return_url: `${urls.focusAppUrl}/plan`,
        features: { ...common, subscription_update: { enabled: false } },
        metadata: { trevana: "focus" },
      },
    },
  ];
  for (const portal of portalSpecs) {
    const existing = portals.find((p) => p.metadata?.trevana === portal.key);
    if (existing) {
      await stripe.billingPortal.configurations.update(
        existing.id,
        portal.params as Stripe.BillingPortal.ConfigurationUpdateParams,
      );
      notes.push(`${portal.params.name} billing portal: updated.`);
      set(portal.setting, existing.id);
    } else {
      const created = await stripe.billingPortal.configurations.create(portal.params);
      notes.push(`${portal.params.name} billing portal: created.`);
      set(portal.setting, created.id);
    }
  }

  return { settings, notes };
}

/** Every item of a Stripe list, page by page. */
async function listAll<T extends { id: string }>(
  page: (startingAfter: string | undefined) => Promise<{ data: T[]; has_more: boolean }>,
): Promise<T[]> {
  const all: T[] = [];
  let after: string | undefined;
  for (;;) {
    const result = await page(after);
    all.push(...result.data);
    if (!result.has_more || result.data.length === 0) return all;
    after = result.data[result.data.length - 1]!.id;
  }
}
