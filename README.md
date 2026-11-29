# Trevana Family

**Chores and habits for the whole family.** Recurring chores are planned automatically by each person's age and available time, kids hand them in (with a photo if asked), parents review, and everyone earns points, XP, and badges. A short daily summary by email, text, or browser notification brings people back to the right screen with one tap.

**Try it:** [trevana.app](https://trevana.app), then **Try the demo**: a read-only demo family, rebuilt every night, so you can look around without signing up.

<p>
  <img src="docs/screenshots/today.png" width="200" alt="Today: the family's chores, a shared goal, XP" />
  <img src="docs/screenshots/review.png" width="200" alt="Review: chores and a reward request waiting for a parent" />
  <img src="docs/screenshots/setup.png" width="200" alt="Quick setup: starter chores picked by room and age" />
  <img src="docs/screenshots/progress.png" width="200" alt="Progress: level, streak, badges" />
</p>

I built this end to end, from the design documents to production: product decisions, data model, API, web app, background jobs, billing, notifications, tests, CI/CD, and operations. This README is a short case study; the full story of each decision is in [docs/mvp-plan.md](docs/mvp-plan.md).

## The problem

Families share chores unevenly: parents carry most of it, kids forget, and nagging is the reminder system. Existing apps are either simple checklists or heavy point economies that turn kids against each other. Trevana plans the work fairly, reminds people once a day instead of nagging, and rewards effort without leaderboards or taking progress away.

## How it works

```mermaid
flowchart LR
  subgraph Browser["Phone or computer browser"]
    PWA["Web app (installable PWA)<br/>Expo Router + react-native-web"]
    SW["Service worker<br/>offline shell, notifications"]
  end
  subgraph Fly["Fly.io"]
    API["API: Fastify + Zod"]
    Jobs["Jobs (pg-boss)<br/>planning, late chores,<br/>daily digests, cleanup"]
  end
  DB[("PostgreSQL<br/>(Neon)")]
  S3[("Photo storage<br/>(S3-compatible)")]
  Stripe["Stripe<br/>Checkout, portal"]
  Resend["Resend<br/>email"]
  Twilio["Twilio<br/>texts"]
  Push["Browser push services"]

  PWA -- "HTTPS, JSON" --> API
  PWA -- "signed upload forms" --> S3
  PWA -- "redirect" --> Stripe
  API --> DB
  Jobs --> DB
  Stripe -- "signed webhook" --> API
  Twilio -- "STOP / START" --> API
  Jobs --> Resend
  Jobs --> Twilio
  Jobs --> Push
  Push --> SW
```

- **One web app, every device.** It's installable (home-screen icon, full screen, offline shell, icon badge) and has no app-store dependency. Instead of push-only notifications, a daily email (free) or text (Pro) carries a **one-tap sign-in link** that opens the exact screen.
- **The API is the only place rules are enforced.** Business rules (recurrence, the chore state machine, capacity-based scheduling, rewards, XP, plans) live in a pure TypeScript package with no I/O; the API applies them, and the app only shows what the API allows. An Alexa skill could be just another client.
- **Contracts are shared.** Every request and response is a Zod schema in one package, used by both the API (validation and serialization) and the app (types).

## Decisions worth a closer look

| Decision                                                                                         | Why                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web app instead of iOS/Android apps                                                              | No Mac or App Review needed, and Stripe keeps about 97% of each payment instead of 70–85%. A daily email or text with a one-tap link does the job of a push notification. |
| One-tap links are hashed, single-use, expiring, and redeemed by a POST from the page             | Email security scanners open links in advance; a GET would use them up. Tokens never reach the referrer or the history.                                                   |
| Plans are enforced server-side, and ending Pro never deletes anything                            | Pro features pause; data, members, and earned points stay. Turning a Pro setting off is always allowed, turning one on isn't.                                             |
| Stripe webhooks only say _which_ customer changed                                                | The API always asks Stripe for the truth and verifies the signature over the raw body; a forged or replayed event can't grant Pro.                                        |
| Rewards are a ledger, never a stored balance                                                     | Balances are sums over append-only entries, and earned progress is never deducted as a punishment (a product rule from the branding doc).                                 |
| A chore's status changes only through one `transition()` function                                | It applies the state machine, rejects stale concurrent updates, writes the audit trail, and releases rewards, all in one transaction.                                     |
| Texts are opt-in with stored consent, code-verified, and rate-limited per account and per number | US carrier rules, and the code endpoint can't be used to text strangers. STOP from Twilio always wins.                                                                    |
| Push endpoints are limited to the browsers' push services                                        | The server sends requests to whatever a browser registers; an allow-list prevents server-side request forgery.                                                            |
| The public demo is read-only and rebuilt nightly through the real services                       | Visitors see real data built by real rules, and can't send email, upload photos, or change what the next visitor sees.                                                    |

## Stack

| Layer    | Choice                                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------ |
| Web app  | Expo Router, React Native for Web, TanStack Query, a hand-written service worker                                   |
| API      | Node 24, Fastify 5, Zod 4 (`fastify-type-provider-zod`)                                                            |
| Data     | PostgreSQL 16, Prisma 7; pg-boss for scheduled jobs (no Redis)                                                     |
| Auth     | argon2id password and PIN hashes, 15-minute JWTs, rotating single-use refresh tokens in an httpOnly cookie         |
| Services | Stripe (billing), Resend (email), Twilio (texts), Web Push, S3-compatible photo storage, Sentry (errors, optional) |
| Hosting  | Fly.io (API and jobs), Neon (Postgres), Cloudflare Pages (web app)                                                 |
| Monorepo | pnpm workspaces, Turborepo, TypeScript (strict, `noUncheckedIndexedAccess`)                                        |

## Quality

- **About 680 unit and integration tests** (Vitest): domain rules, every API module against a real Postgres, and the app's pure logic. External services are behind interfaces with in-memory fakes, so CI needs no accounts.
- **15 end-to-end tests** (Playwright) drive the built web app against the built API: setup, kids' and parents' flows, photo proof with pin mark-up, rewards, progress, notifications, emailed sign-in links, texts, the installable app (including opening offline), and the demo.
- **CI** runs formatting, lint, type checks, tests, the web build, and the production Docker image on every push. **CD** deploys main after CI: the API to Fly (migrations first), then the web app.
- **Production checks:** the API refuses to start with development secrets, test keys, or non-https addresses.

## Run it locally

Needs Node 24+, pnpm, and Docker.

```sh
pnpm install
pnpm db:up                                   # Postgres + S3-compatible storage
cp apps/api/.env.example apps/api/.env
pnpm --filter @trevana/api dev               # API on :3000 (builds the demo family on start)
pnpm --filter @trevana/web dev               # web app on :8081
pnpm test                                    # all unit and integration tests
```

To run it on your own server (Docker Compose, with HTTPS through Tailscale or a Cloudflare Tunnel), see [docs/self-host.md](docs/self-host.md).

Emails and texts go to an in-memory outbox in development (`/v1/dev/outbox`, `/v1/dev/texts`), so sign-in links and codes work without any accounts.

## More

- [docs/mvp-plan.md](docs/mvp-plan.md): data model, rules, and the roadmap with every decision.
- [docs/deploy.md](docs/deploy.md): the production runbook.
- [docs/self-host.md](docs/self-host.md): running it on your own machine.
- [CLAUDE.md](CLAUDE.md): architecture rules and conventions.
- [docs/trevana-suite.md](docs/trevana-suite.md): the planned Trevana Team and Trevana Focus apps.
