/**
 * `pnpm --filter @trevana/api stripe:setup [--app-url https://trevana.app] [--api-url https://api.trevana.app] [--focus-app-url ...]`
 *
 * Creates (or finds) everything Trevana sells in the Stripe account whose
 * key is in STRIPE_SECRET_KEY, then prints the API settings and the
 * `fly secrets set` command. See lib/billing/setup.ts and docs/deploy.md.
 * Needs no database. The key is never printed.
 */
import Stripe from "stripe";
import { focusUrlFrom } from "../config.js";
import { setUpStripe } from "../lib/billing/setup.js";

function flag(name: string): string | undefined {
  const args = process.argv.slice(2);
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : undefined;
}

const trim = (url: string) => url.replace(/\/+$/, "");

const secretKey = process.env.STRIPE_SECRET_KEY;
const appUrl = trim(flag("app-url") ?? process.env.APP_URL ?? "");
const apiUrl = trim(flag("api-url") ?? process.env.API_URL ?? "");

// Real keys are long letters and digits after the prefix; "sk_live_..." is the docs' placeholder.
if (!secretKey || !/^(sk|rk)_(test|live)_[A-Za-z0-9]{20,}$/.test(secretKey.trim())) {
  console.error(
    "Set STRIPE_SECRET_KEY to your Stripe secret key: the whole value from Stripe, " +
      "Developers > API keys > Secret key (Reveal), starting sk_live_ or sk_test_.",
  );
  process.exit(1);
}
if (!appUrl || !apiUrl) {
  console.error(
    "Give the addresses: --app-url https://trevana.app --api-url https://api.trevana.app",
  );
  process.exit(1);
}
const focusAppUrl = trim(
  flag("focus-app-url") ?? process.env.FOCUS_APP_URL ?? focusUrlFrom(appUrl),
);
const live = secretKey.includes("_live_");

console.log(`Stripe ${live ? "LIVE" : "test"} mode`);
console.log(`  Family ${appUrl} · Focus ${focusAppUrl} · API ${apiUrl}\n`);

const stripe = new Stripe(secretKey.trim(), { maxNetworkRetries: 2, timeout: 30_000 });
let result: Awaited<ReturnType<typeof setUpStripe>>;
try {
  result = await setUpStripe(stripe, { appUrl, focusAppUrl, apiUrl });
} catch (error) {
  if (error instanceof Stripe.errors.StripeAuthenticationError) {
    console.error("Stripe refused this key. Copy the secret key again (Developers > API keys).");
  } else if (error instanceof Stripe.errors.StripePermissionError) {
    console.error(
      "This key can't manage products, webhooks, or portals. Use the standard secret key, not a restricted one.",
    );
  } else if (error instanceof Stripe.errors.StripeError) {
    // Anything made before this is reused on the next run.
    console.error(`Stripe: ${error.message}\nFix that and run this again.`);
  } else {
    throw error;
  }
  process.exit(1);
}
const { settings, notes } = result;

for (const note of notes) console.log(note);
console.log("\nSettings for the API:");
for (const { name, value } of settings) console.log(`  ${name}=${value}`);

if (live) {
  console.log("\nSet them in production (add STRIPE_SECRET_KEY=<this key> if it isn't set yet):");
  console.log(`fly secrets set ${settings.map(({ name, value }) => `${name}=${value}`).join(" ")}`);
} else {
  console.log("\nFor local testing, put these and STRIPE_SECRET_KEY in apps/api/.env.");
}
