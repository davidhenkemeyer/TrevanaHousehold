# Deploying Trevana Family

This runbook puts Trevana Family online: the API and its jobs, the database, photo storage, the web app, email, browser notifications, payments, and (optionally) texts. The code is ready for every step; each step needs an account, a payment, or a decision, so it's done by the owner. Steps are in order, and each lists what it produces for the next one. Every API setting is explained in [apps/api/.env.production.example](../apps/api/.env.production.example).

Recommended setup (any equivalent works; the API is a plain container):

| Piece                 | Service                                | Cost at small scale                        |
| --------------------- | -------------------------------------- | ------------------------------------------ |
| Domain                | `trevana.app` (Cloudflare Registrar)   | about $15/year                             |
| API and jobs          | Fly.io, one machine                    | about $5/month                             |
| Database              | Neon Postgres 16 (Launch plan)         | about $19/month                            |
| Photos                | AWS S3 (or Cloudflare R2; see step 3)  | pennies at first                           |
| Web app               | Cloudflare Pages                       | free                                       |
| Email                 | Resend                                 | free up to about 3,000 emails a month      |
| Browser notifications | Web Push                               | free                                       |
| Payments              | Stripe                                 | about 2.9% + 30¢ per charge                |
| Texts (Pro, optional) | Twilio, toll-free number               | about $2.15/month plus about 1.2¢ per text |
| Errors and uptime     | Sentry (free tier), any uptime monitor | free                                       |

The database isn't free: the background-job queue checks it every few seconds, so it never sleeps, and a month of the smallest size is about 180 compute-hours (Neon's free plan has 100). A cheaper alternative is Postgres on a small Fly machine with a volume (a few dollars a month; backups are then up to you). Check current prices when signing up.

## 0. Decided

- **Domain: `trevana.app`.** The web app lives at `trevana.app` and the API at `api.trevana.app`. The web app's sign-in cookie only works reliably when both share a parent domain (Safari blocks cookies between unrelated domains such as `*.fly.dev` and `*.pages.dev`). `.app` domains are https-only, which the app needs anyway. `trevana.com` is taken.
- **Web only:** no app stores (see the plan's Step 13). People install the web app to their home screen.

## 1. Domain

Register `trevana.app` (Cloudflare Registrar is simplest, since Pages and DNS are there too). Everything below adds DNS records to it.

## 2. Database (Neon)

1. Create a Neon project with Postgres 16, in the region closest to your Fly region.
2. Copy the **pooled** connection string: it becomes `DATABASE_URL`. Keep the **direct** one for running migrations by hand if you ever need to. Both end with `?sslmode=require`.

3. Use a paid plan (Launch) from the start. The job queue checks the database every few seconds, so it never scales to zero: the smallest size runs about 180 compute-hours a month, and the free plan's 100 run out mid-month, after which Neon suspends the database until the next month. A warning like "85% of your monthly compute allowance" means this, not traffic.

Produces: `DATABASE_URL`.

## 3. Photo storage (S3, or R2)

The app uploads photos with presigned POST forms, which AWS S3 supports and Cloudflare R2 doesn't. **Use S3** (no code change), or ask for the small switch to presigned PUT uploads before choosing R2 (the bucket's CORS rule already allows PUT).

1. Create a **private** bucket named `trevana-photos` (never public: photos are only reached through signed URLs).
2. Create an access key that can read and write that bucket only.
3. Endpoint and region: S3: `https://s3.<region>.amazonaws.com` and the bucket's region. R2: `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` and `auto`.
4. After step 4's secrets exist, apply the bucket's CORS and lifecycle rules once, from this computer:

   ```sh
   cd apps/api
   # A temporary env file with the production values. Never commit it; delete it after.
   npx tsx --env-file=prod.env src/jobs/run-once.ts storage-setup
   ```

   This lets the web app upload and view photos, expires proof photos after 120 days (a backstop: the cleanup job deletes them 90 days after review), and aborts stale uploads.

Produces: `S3_ENDPOINT`, `S3_PUBLIC_URL` (usually the same as the endpoint), `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`.

## 4. Keys you generate

- `JWT_SECRET`: `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`. It also signs email unsubscribe links, so keep it stable.
- `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`: `pnpm --filter @trevana/api push:keys`. **Keep them forever**: a new pair cuts off every browser that turned notifications on.

## 5. Email (Resend)

1. Create a Resend account, add the domain `trevana.app`, and add the DNS records it shows (SPF and DKIM). Add a DMARC record too, starting with `v=DMARC1; p=none; rua=mailto:<you>`. Wait until Resend says the domain is verified.
2. Create an API key with sending access.
3. Check after launch: sign up, confirm the email from the inbox (not spam), and use "Email me a sign-in link".

Produces: `RESEND_API_KEY`; `EMAIL_FROM` (default `Trevana Family <hello@trevana.app>`).

## 6. Payments (Stripe)

Pro is $4.99 a month or $34.99 a year, after the app's own 30-day trial (no card needed, so don't add a Stripe trial).

1. Create a Stripe account. In Settings > Public details, add your support email and the links to the privacy policy and terms.
2. Set everything up with the script, which sells Family's Pro and Focus's plans (it needs no database, and it can safely run again). It makes the products and prices, a webhook for each app, and a billing portal for each. Then it prints the settings, and for a live key the `fly secrets set` command. PowerShell, from the repo root, with the standard secret key from Developers > API keys:
   ```powershell
   $env:STRIPE_SECRET_KEY="sk_live_..."
   pnpm --filter @trevana/api stripe:setup --app-url https://trevana.app --api-url https://api.trevana.app
   Remove-Item Env:STRIPE_SECRET_KEY
   ```
   Run the printed `fly secrets set ...`, adding `STRIPE_SECRET_KEY=sk_live_...` the first time. A webhook's signing secret is shown only when the script creates it. On a later run it says where to find the secret in Stripe (Developers > Webhooks) instead.
3. To try it locally first, run the script with a test key (`sk_test_...`) and local addresses. It skips the webhooks, because Stripe can't reach localhost. Put its settings and the key in `apps/api/.env`, and use `stripe listen --forward-to localhost:3000/v1/billing/stripe` for the webhook secret.
4. Sales tax: Stripe doesn't collect it unless you turn on Stripe Tax. Whether you need to depends on where you sell.
5. Check it: on a family past its trial, buy Pro (with the card `4242 4242 4242 4242` in test mode); the Pro screen should say "Pro · renews ...". Open "Manage subscription", cancel, come back: "Pro · ends ...". `GET /v1/features` shows `"payments": true`.
6. Discount codes: create a coupon and a promotion code in Stripe (Products > Coupons), e.g. `FRIENDS50` for 50% off, with an expiry, a usage limit, or first-time customers only. Checkout accepts them, and a 100%-off code skips the card.
7. Free Pro (friends, family, testers): `pnpm --filter @trevana/api gift:code --days 365 --uses 5 --note "Beta testers"` (run with the production env file) prints a code like `ABCD-2345-EFGH`, redeemed on the Pro screen under "Have a code?". Or give one family Pro directly: `grant:pro <familyId> <YYYY-MM-DD>`. Never edit `Subscription` rows by hand.

Produces: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_YEARLY`, `STRIPE_PORTAL_CONFIG`, and Focus's settings (below).

## 7. Texts (Twilio, optional)

The app works without texts: until Twilio is set, "Daily text" says texts aren't available yet. US carriers deliver texts only from a registered sender, and registration can take a week or more, so start early.

1. Create a Twilio account and buy a **toll-free number** (simplest for a small sender), then submit **toll-free verification** for it: describe the daily chore summary, link the opt-in screen (Notification settings > Daily text, with its consent wording) and your privacy policy. (The alternative is a local number on an A2P 10DLC sole-proprietor campaign: $4.50 + $15 once, then $2/month.)
2. Messaging > Advanced Opt-Out: leave Twilio's standard STOP, START, and HELP replies on; set the HELP reply to name Trevana Family and your support email.
3. On the number (or its Messaging Service): "A message comes in" webhook, `https://api.trevana.app/v1/sms/twilio`, HTTP POST. The API checks Twilio's signature against `API_URL`.

Produces: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` (the number, `+1...`, or a Messaging Service id `MG...`).

## 8. API (Fly.io)

The image is built from [apps/api/Dockerfile](../apps/api/Dockerfile); [fly.toml](../fly.toml) configures it, and its release command applies database migrations before each new version takes traffic.

```sh
fly launch --no-deploy --copy-config      # from the repo root; pick the app name and region, update fly.toml
fly secrets set DATABASE_URL=... JWT_SECRET=... \
  CORS_ORIGINS=https://trevana.app,https://team.trevana.app,https://focus.trevana.app \
  APP_URL=https://trevana.app API_URL=https://api.trevana.app \
  S3_ENDPOINT=... S3_PUBLIC_URL=... S3_BUCKET=trevana-photos S3_REGION=... S3_ACCESS_KEY=... S3_SECRET_KEY=... \
  RESEND_API_KEY=... VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... \
  STRIPE_SECRET_KEY=... STRIPE_WEBHOOK_SECRET=... STRIPE_PRICE_MONTHLY=... STRIPE_PRICE_YEARLY=...
# Optional: TWILIO_ACCOUNT_SID=... TWILIO_AUTH_TOKEN=... TWILIO_FROM=... SENTRY_DSN=...
fly deploy
fly certs add api.trevana.app             # then add the DNS record Fly shows
curl https://api.trevana.app/health       # {"status":"ok"}
```

- `CORS_ORIGINS` must list every web app that calls the API. A missing one fails in the browser as "Can't reach Trevana right now".
- The API refuses to start in production with a missing or development value, a Stripe test key, or a non-https address, and lists every problem.
- One machine runs the API and the background jobs (`RUN_JOBS=true`), including the nightly demo rebuild. To scale out, run `node dist/worker.js` as a separate process and set `RUN_JOBS=false` on the web machines.
- Health checks: `/health` checks the database; `/health/live` only that the process answers.

## 9. Web apps (Cloudflare Pages)

Each app is its own Pages project ("Direct upload": the deploy workflow in step 10 uploads each build), with its own custom domain:

| App            | Package     | Pages project   | Custom domain       |
| -------------- | ----------- | --------------- | ------------------- |
| Trevana Family | `web`       | `trevana`       | `trevana.app`       |
| Trevana Team   | `team-web`  | `trevana-team`  | `team.trevana.app`  |
| Trevana Focus  | `focus-web` | `trevana-focus` | `focus.trevana.app` |

1. Create the three projects and add each custom domain (Pages adds the DNS record when the domain is on Cloudflare). If a project already exists under another name, keep it and set that name in the workflow's variables (step 10).
2. The deploys happen from GitHub Actions (step 10). To deploy one by hand instead, for example Team: `EXPO_PUBLIC_API_URL=https://api.trevana.app pnpm --filter @trevana/team-web export:web`, then `npx wrangler pages deploy apps/team-web/dist --project-name=trevana-team`.
3. Check each: open it, sign up, reload (you stay signed in), and open a deep link such as `/review` in a new tab. Each app's `public/_redirects` and `public/_headers` handle routing and caching. Signed out, `/` shows the landing page, with the video playing when tapped.

## 10. Continuous deployment (GitHub Actions)

[.github/workflows/deploy.yml](../.github/workflows/deploy.yml) runs after CI passes on `main`: it deploys the API to Fly (migrations first), then the three web apps to Pages, one job each. Each part skips itself, with a notice, until its secrets exist.

In the GitHub repository, Settings > Environments, create `production` and add:

- Secrets: `FLY_API_TOKEN` (`fly tokens create deploy`), `CLOUDFLARE_API_TOKEN` (a token with "Cloudflare Pages: Edit"), `CLOUDFLARE_ACCOUNT_ID`.
- Variables (optional): `API_URL` (default `https://api.trevana.app`); the Pages project names `PAGES_PROJECT` (default `trevana`), `TEAM_PAGES_PROJECT` (default `trevana-team`), and `FOCUS_PAGES_PROJECT` (default `trevana-focus`).

"Run workflow" in the Actions tab redeploys `main` by hand.

## 11. ntfy (optional)

Notifications in the free ntfy app, as an alternative to browser notifications (handy on iPhone, where browser notifications need Trevana on the Home Screen). Set `NTFY_URL` to `https://ntfy.sh` or your own ntfy server, plus `NTFY_TOKEN` if your server needs a token to publish. Each person then finds "ntfy app" in Notification settings. On public ntfy.sh anyone who knows a topic can read it: topics are long and random, and messages never carry sign-in links.

### Selling Trevana Focus (optional)

Focus uses the same Stripe account and `STRIPE_SECRET_KEY`, with its own products, webhook endpoint, and portal configuration, so Family's portal never offers Focus plans and the other way round. Unset, Focus has nothing for sale; the trial and gift codes still work.

1. `stripe:setup` (section 6, step 2) makes all of it:
   - the products "Trevana Focus Basic" ($3.99 monthly, $29.99 yearly), "Trevana Focus Silver" ($6.99, $54.99), and "Trevana Focus Gold" ($9.99, $79.99), with prices from `FOCUS_LIST_PRICES` and no Stripe trials, since the app has its own 30 days of Gold;
   - the webhook `https://api.trevana.app/v1/focus/billing/stripe`;
   - Focus's portal, which offers the card, invoices, and cancelling at the period's end; switching plans happens in the app.

   It prints `STRIPE_FOCUS_WEBHOOK_SECRET`, `STRIPE_FOCUS_PORTAL_CONFIG`, and the six `STRIPE_FOCUS_PRICE_*` settings with Family's. Set all of them or none; the API refuses a partial set. `GET /v1/features` then shows `"focusPayments": true`.

2. Check it (in test mode first, with `stripe listen --forward-to localhost:3000/v1/focus/billing/stripe`): buy Basic with `4242 4242 4242 4242` on Focus's plan page, switch to Gold, then cancel from Manage billing; the plan page shows each step.
3. Free plans: `focus:gift-code --tier GOLD --days 90 [--uses 5] [--expires YYYY-MM-DD] [--note ...]` prints a code redeemed on the plan page; `focus:grant <userId> <tier> <YYYY-MM-DD>` gives one person a plan. Never edit `FocusSubscription` rows by hand.

### Trevana Focus's AI coach (optional)

The coach needs an Anthropic API key; without one, Focus works with its examples and forms and hides the coach.

1. At console.anthropic.com, create an API key for production (a separate workspace makes its spending easy to see), and set a monthly spend limit there.
2. `fly secrets set ANTHROPIC_API_KEY=sk-ant-...` (this restarts the API). `GET /v1/features` then shows `"coach": true`.
3. Before turning it on for people, run the eval once with that key locally: `pnpm --filter @trevana/api eval:coach` (it costs about a few dollars and prints the total).
4. Watch the cost: the daily usage email shows the coach's calls and cost, and `stats` shows it per window.

### Use Focus in Claude (nothing to set)

The connector works once the API is on https: there are no keys. `MCP_REDIRECT_URIS` (optional) lists where Claude may be sent back after someone allows it; the default is Claude's two callbacks.

- **Locally:** `npx @modelcontextprotocol/inspector`, then connect to `http://localhost:3000/mcp/focus` and follow its OAuth flow (it's a loopback client, so it's allowed).
- **In production:** in Claude, Settings > Connectors > Add custom connector, name it Trevana Focus, URL `https://api.trevana.app/mcp/focus`; sign in and allow, then ask "What's on my Focus today?"
- Claude's servers call `/oauth/register`, `/oauth/token` and `/mcp/focus` from Anthropic's addresses; don't put an IP allowlist or a buffering proxy in front of them.

## 12. Errors and uptime

- **Sentry** (optional): create a Node project and set `SENTRY_DSN` on the API. It reports unexpected server errors and failed jobs, with the route pattern only (no URLs, request bodies, or personal data).
- **Uptime:** add two checks in any uptime monitor (UptimeRobot and Better Stack have free plans): `https://api.trevana.app/health` (expects `{"status":"ok"}`) and `https://trevana.app`. Fly also restarts the machine if `/health` fails.
- **Logs:** `fly logs`.
- **Usage (who's using Trevana):**
  - Set `USAGE_REPORT_TO` to your address (`fly secrets set USAGE_REPORT_TO=...`). Each morning (13:00 UTC) it emails a summary of the last 24 hours: new accounts, active people, sign-ins, demo visits, feedback, and per app (new and active families, workspaces, and Focus people; Pro and trials).
  - Add `SIGNUP_ALERTS=true` for an email each hour in which someone signed up, with their name, address, and which apps they've set up.
  - Any time: `pnpm --filter @trevana/api stats` prints the same numbers over 24 hours, 7 days, and 30 days. Against production, from `apps/api` with the production env file: `npx tsx --env-file=prod.env src/jobs/run-once.ts stats` (or on the machine: `fly ssh console -C "node dist/jobs/run-once.js stats"`).
  - It's all counted from data the apps already keep (no tracking scripts); the public demo is left out.

## 13. Before launch

- **Real phones:** install on an iPhone (Safari, Share, Add to Home Screen) and an Android phone; take and upload a photo; turn on notifications; tap through an email and a text link.
- **Privacy policy and terms:** drafted at `https://trevana.app/privacy` and `/terms` (`apps/web/src/features/legal/content.ts`), linked from all three apps' sign-up screens and Family's Me screen. Before launch: fill in `LEGAL_DETAILS` (who runs Trevana, a mailing address, the governing state, the photo storage provider), have a lawyer review them (especially the children's section, which matters for COPPA, and the refund and liability terms), then add the two URLs in Stripe (Settings > Public details, and the billing portal) and in Twilio's toll-free verification. Account deletion is by email for now.
- **Name:** a trademark search on "Trevana" and "Trevana Family" (USPTO, classes 9 and 42). A quick check in November 2026 found no TREVANA filing; ask about the closest marks, both outside software: TREVENA (registered, 4652617, pharmaceuticals) and TRENAVA (pending, 99171009, dietary supplements).
- **Icons:** final icons go in `assets/brand/trevana-family/`, then `pnpm --filter @trevana/web icons`.
- **The demo:** `https://trevana.app`, Try the demo. It's built when the API starts and rebuilt nightly; `pnpm --filter @trevana/api demo:reset` rebuilds it now.

## Don'ts

- Don't run `db:seed` against production; real families sign up in the app.
- Don't commit env files with real values (`.gitignore` blocks `.env*` except the examples).
- Don't make the photo bucket public.
- Don't change `VAPID_*` or `JWT_SECRET` casually: the first cuts off browser notifications, the second breaks unsubscribe links in emails already sent (and signs everyone out of their 15-minute sessions).
- Don't edit `Subscription` rows or `trialEndsAt` by hand; use Stripe, or `grant:pro` for gifts.
