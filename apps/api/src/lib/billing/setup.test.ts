import type Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { WEBHOOK_EVENTS, productSpecs, setUpStripe } from "./setup.js";

/** Just enough of Stripe's API, in memory, for the setup script. */
function fakeStripe() {
  let n = 0;
  const id = (prefix: string) => `${prefix}_${++n}`;
  const products: {
    id: string;
    name: string;
    active: boolean;
    metadata: Record<string, string>;
  }[] = [];
  const prices: {
    id: string;
    product: string;
    unit_amount: number;
    recurring: { interval: string };
    lookup_key: string | null;
    active: boolean;
  }[] = [];
  const webhooks: {
    id: string;
    url: string;
    enabled_events: string[];
    status: string;
    secret?: string;
  }[] = [];
  const portals: {
    id: string;
    active: boolean;
    metadata: Record<string, string>;
    params: unknown;
  }[] = [];
  const page = <T>(data: T[]) => Promise.resolve({ data, has_more: false });
  const calls = { created: 0, portalUpdates: 0 };

  const stripe = {
    products: {
      list: () => page(products),
      create: (p: { name: string; metadata: Record<string, string> }) => {
        calls.created++;
        const product = { id: id("prod"), active: true, ...p };
        products.push(product);
        return Promise.resolve(product);
      },
    },
    prices: {
      list: (q: { lookup_keys: string[] }) =>
        page(
          prices.filter((p) => p.active && p.lookup_key && q.lookup_keys.includes(p.lookup_key)),
        ),
      create: (p: {
        product: string;
        unit_amount: number;
        recurring: { interval: string };
        lookup_key: string;
      }) => {
        calls.created++;
        const price = { id: id("price"), active: true, ...p };
        prices.push(price);
        return Promise.resolve(price);
      },
    },
    webhookEndpoints: {
      list: () => page(webhooks.map(({ secret: _secret, ...rest }) => rest)),
      create: (p: { url: string; enabled_events: string[] }) => {
        calls.created++;
        const hook = { id: id("we"), status: "enabled", secret: id("whsec"), ...p };
        webhooks.push(hook);
        return Promise.resolve(hook);
      },
      update: () => Promise.resolve({}),
    },
    billingPortal: {
      configurations: {
        list: () => page(portals),
        create: (p: { metadata: Record<string, string> }) => {
          calls.created++;
          const portal = { id: id("bpc"), active: true, metadata: p.metadata, params: p };
          portals.push(portal);
          return Promise.resolve(portal);
        },
        update: (portalId: string, p: unknown) => {
          calls.portalUpdates++;
          portals.find((x) => x.id === portalId)!.params = p;
          return Promise.resolve({});
        },
      },
    },
  };
  return { stripe: stripe as unknown as Stripe, products, prices, webhooks, portals, calls };
}

const urls = {
  appUrl: "https://trevana.app",
  focusAppUrl: "https://focus.trevana.app",
  apiUrl: "https://api.trevana.app",
};

const settingNames = [
  "STRIPE_PRICE_MONTHLY",
  "STRIPE_PRICE_YEARLY",
  "STRIPE_FOCUS_PRICE_BASIC_MONTHLY",
  "STRIPE_FOCUS_PRICE_BASIC_YEARLY",
  "STRIPE_FOCUS_PRICE_SILVER_MONTHLY",
  "STRIPE_FOCUS_PRICE_SILVER_YEARLY",
  "STRIPE_FOCUS_PRICE_GOLD_MONTHLY",
  "STRIPE_FOCUS_PRICE_GOLD_YEARLY",
  "STRIPE_WEBHOOK_SECRET",
  "STRIPE_FOCUS_WEBHOOK_SECRET",
  "STRIPE_PORTAL_CONFIG",
  "STRIPE_FOCUS_PORTAL_CONFIG",
];

describe("stripe:setup", () => {
  it("creates the products, prices, webhooks and portals, and returns every setting", async () => {
    const fake = fakeStripe();
    const { settings } = await setUpStripe(fake.stripe, urls);

    expect(settings.map((s) => s.name)).toEqual(settingNames);
    expect(fake.products.map((p) => p.name)).toEqual([
      "Trevana Pro",
      "Trevana Focus Basic",
      "Trevana Focus Silver",
      "Trevana Focus Gold",
    ]);
    const amounts = Object.fromEntries(fake.prices.map((p) => [p.lookup_key, p.unit_amount]));
    expect(amounts).toMatchObject({
      trevana_family_pro_monthly: 499,
      trevana_family_pro_yearly: 3499,
      trevana_focus_basic_monthly: 399,
      trevana_focus_gold_yearly: 7999,
    });
    expect(fake.webhooks.map((w) => w.url)).toEqual([
      "https://api.trevana.app/v1/billing/stripe",
      "https://api.trevana.app/v1/focus/billing/stripe",
    ]);
    expect(fake.webhooks[0]!.enabled_events).toEqual([...WEBHOOK_EVENTS]);

    // Family's portal switches only between Family's own two prices; Focus's never switches.
    const family = fake.portals.find((p) => p.metadata.trevana === "family")!.params as {
      features: { subscription_update: { products: { prices: string[] }[] } };
    };
    const familyPrices = settings
      .filter((s) => s.name === "STRIPE_PRICE_MONTHLY" || s.name === "STRIPE_PRICE_YEARLY")
      .map((s) => s.value);
    expect(family.features.subscription_update.products).toEqual([
      expect.objectContaining({ prices: familyPrices }),
    ]);
    const focus = fake.portals.find((p) => p.metadata.trevana === "focus")!.params as {
      features: { subscription_update: { enabled: boolean } };
      default_return_url: string;
    };
    expect(focus.features.subscription_update.enabled).toBe(false);
    expect(focus.default_return_url).toBe("https://focus.trevana.app/plan");
  });

  it("reuses everything on a second run, and can't re-read webhook secrets", async () => {
    const fake = fakeStripe();
    const first = await setUpStripe(fake.stripe, urls);
    const created = fake.calls.created;

    const second = await setUpStripe(fake.stripe, urls);
    expect(fake.calls.created).toBe(created);
    expect(fake.calls.portalUpdates).toBe(2);
    const withoutSecrets = first.settings.filter((s) => !s.name.endsWith("WEBHOOK_SECRET"));
    expect(second.settings).toEqual(withoutSecrets);
    expect(second.notes.join("\n")).toContain("Developers > Webhooks");
  });

  it("keeps a price whose amount differs, and says so", async () => {
    const fake = fakeStripe();
    await setUpStripe(fake.stripe, urls);
    fake.prices.find((p) => p.lookup_key === "trevana_family_pro_monthly")!.unit_amount = 599;

    const { notes, settings } = await setUpStripe(fake.stripe, urls);
    expect(notes.join("\n")).toMatch(/trevana_family_pro_monthly: KEPT, but it's \$5\.99\/month/);
    expect(settings.find((s) => s.name === "STRIPE_PRICE_MONTHLY")).toBeDefined();
  });

  it("skips webhooks for an address Stripe can't reach", async () => {
    const fake = fakeStripe();
    const { settings, notes } = await setUpStripe(fake.stripe, {
      ...urls,
      apiUrl: "http://localhost:3000",
    });
    expect(fake.webhooks).toHaveLength(0);
    expect(settings.some((s) => s.name.endsWith("WEBHOOK_SECRET"))).toBe(false);
    expect(notes.join("\n")).toContain("stripe listen");
  });

  it("prices every Focus tier from the plans module", () => {
    expect(productSpecs().flatMap((p) => p.prices)).toHaveLength(8);
  });
});
