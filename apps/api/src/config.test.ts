import { describe, expect, it } from "vitest";
import { lanRank, loadConfig } from "./config.js";

describe("lanRank (which address phones use to reach local photo storage)", () => {
  it("prefers home network ranges and skips VPN addresses", () => {
    const addresses = ["100.89.75.7", "172.30.128.1", "192.168.86.64", "10.0.0.5"];
    const best = addresses.filter((a) => lanRank(a) > 0).sort((a, b) => lanRank(b) - lanRank(a));
    expect(best).toEqual(["192.168.86.64", "10.0.0.5", "172.30.128.1"]);
    expect(lanRank("100.89.75.7")).toBe(0);
    expect(lanRank("172.15.0.1")).toBe(0);
  });
});

describe("production configuration", () => {
  const good = {
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://u:p@db.example.com/trevana",
    JWT_SECRET: "a-real-production-secret-of-at-least-32-chars",
    CORS_ORIGINS: "https://app.example.com",
    S3_ENDPOINT: "https://account.r2.cloudflarestorage.com",
    S3_PUBLIC_URL: "https://account.r2.cloudflarestorage.com",
    S3_ACCESS_KEY: "key",
    S3_SECRET_KEY: "a-real-storage-secret",
    STRIPE_SECRET_KEY: "sk_live_example",
    STRIPE_WEBHOOK_SECRET: "whsec_example",
    STRIPE_PRICE_MONTHLY: "price_monthly",
    STRIPE_PRICE_YEARLY: "price_yearly",
    APP_URL: "https://trevana.app/",
    RESEND_API_KEY: "re_example",
    API_URL: "https://api.trevana.app",
    VAPID_PUBLIC_KEY: "BPublicKeyExample",
    VAPID_PRIVATE_KEY: "privateKeyExample",
  };

  it("accepts a complete production setup", () => {
    const config = loadConfig(good);
    expect(config.cookieSecure).toBe(true);
    expect(config.storage.createBucket).toBe(false);
    expect(config.trustProxy).toBe(false);
    expect(config.billing).toEqual({
      secretKey: "sk_live_example",
      webhookSecret: "whsec_example",
      priceMonthly: "price_monthly",
      priceYearly: "price_yearly",
    });
    expect(config.appUrl).toBe("https://trevana.app");
    expect(config.email.resendApiKey).toBe("re_example");
    expect(config.devTools).toBe(false);
    expect(config.apiUrl).toBe("https://api.trevana.app");
    expect(config.push).toEqual({
      publicKey: "BPublicKeyExample",
      privateKey: "privateKeyExample",
      subject: "mailto:hello@trevana.app",
    });
  });

  it("refuses development defaults and missing settings, listing every problem", () => {
    const run = () =>
      loadConfig({
        ...good,
        JWT_SECRET: "dev-only-secret-change-me-0123456789abcdef",
        S3_SECRET_KEY: "chores-dev-secret",
        CORS_ORIGINS: "",
        S3_PUBLIC_URL: undefined,
        STRIPE_SECRET_KEY: "sk_test_oops",
        STRIPE_WEBHOOK_SECRET: undefined,
        APP_URL: "http://trevana.app",
        RESEND_API_KEY: undefined,
        API_URL: "http://api.trevana.app",
        VAPID_PRIVATE_KEY: undefined,
      });
    expect(run).toThrow(/JWT_SECRET/);
    expect(run).toThrow(/API_URL/);
    expect(run).toThrow(/VAPID_PUBLIC_KEY/);
    expect(run).toThrow(/APP_URL/);
    expect(run).toThrow(/RESEND_API_KEY/);
    expect(run).toThrow(/not a test key/);
    expect(run).toThrow(/STRIPE_WEBHOOK_SECRET/);
    expect(run).toThrow(/S3_SECRET_KEY/);
    expect(run).toThrow(/CORS_ORIGINS/);
    expect(run).toThrow(/S3_PUBLIC_URL/);
  });

  it("self-hosted: payments, email, and push keys are optional; real secrets and https aren't", () => {
    const selfHosted = {
      NODE_ENV: "production",
      SELF_HOSTED: "true",
      DATABASE_URL: "postgresql://u:p@postgres:5432/trevana",
      JWT_SECRET: "a-real-production-secret-of-at-least-32-chars",
      CORS_ORIGINS: "https://trevana.home.example",
      APP_URL: "https://trevana.home.example",
      API_URL: "https://trevana.home.example",
      S3_ENDPOINT: "http://storage:9000",
      S3_PUBLIC_URL: "https://trevana.home.example:8443",
      S3_SECRET_KEY: "a-real-storage-secret",
    };
    const config = loadConfig(selfHosted);
    expect(config.selfHosted).toBe(true);
    expect(config.storage.createBucket).toBe(true);
    expect(config.billing).toBeUndefined();
    expect(config.devTools).toBe(false);
    expect(() => loadConfig({ ...selfHosted, APP_URL: "http://trevana.home.example" })).toThrow(
      /APP_URL/,
    );
    expect(() =>
      loadConfig({ ...selfHosted, JWT_SECRET: "dev-only-secret-change-me-0123456789abcdef" }),
    ).toThrow(/JWT_SECRET/);
  });

  it("treats texts as optional, but refuses half a Twilio setup", () => {
    expect(loadConfig(good).sms).toBeUndefined();
    const full = {
      TWILIO_ACCOUNT_SID: "AC123",
      TWILIO_AUTH_TOKEN: "token",
      TWILIO_FROM: "+15005550006",
    };
    expect(loadConfig({ ...good, ...full }).sms).toEqual({
      accountSid: "AC123",
      authToken: "token",
      from: "+15005550006",
    });
    expect(() => loadConfig({ ...good, TWILIO_ACCOUNT_SID: "AC123" })).toThrow(/TWILIO/);
  });

  it("requires https origins and photo URLs", () => {
    expect(() => loadConfig({ ...good, CORS_ORIGINS: "*" })).toThrow(/explicit https/);
    expect(() => loadConfig({ ...good, CORS_ORIGINS: "http://app.example.com" })).toThrow(
      /explicit https/,
    );
    expect(() => loadConfig({ ...good, S3_PUBLIC_URL: "http://photos.example.com" })).toThrow(
      /must be https/,
    );
  });

  it("reads proxy trust and the cookie flag", () => {
    expect(loadConfig({ ...good, TRUST_PROXY: "true" }).trustProxy).toBe(true);
    expect(loadConfig({ ...good, TRUST_PROXY: "1" }).trustProxy).toBe(1);
    expect(loadConfig({ ...good, TRUST_PROXY: "nonsense" }).trustProxy).toBe(false);
    const dev = loadConfig({ DATABASE_URL: "postgresql://x", JWT_SECRET: good.JWT_SECRET });
    expect(dev.cookieSecure).toBe(false);
    expect(loadConfig({ ...good, COOKIE_SECURE: "false" }).cookieSecure).toBe(false);
  });
});
