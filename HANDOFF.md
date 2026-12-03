# Handoff: Trevana Family

State as of 27 Nov 2026, on `main` (`origin` is https://github.com/davidhenkemeyer/TrevanaHousehold). Everything through Step 13 is pushed, and CI passes on it.

Trevana Family is a family chore and habit **web app** (an installable PWA; the native iOS/Android apps were dropped in Step 13). It's the first app of the Trevana suite. Start with these:

- [CLAUDE.md](CLAUDE.md): stack, architecture rules, layout, commands, and conventions. **Read this first.**
- [docs/mvp-plan.md](docs/mvp-plan.md): data model, state machine, rules, the roadmap with "as built" notes per step, and every product decision made so far.
- [docs/trevana-suite.md](docs/trevana-suite.md): what the other Trevana apps will share, and the Trevana Focus AI-coach design.
- [docs/deploy.md](docs/deploy.md): the production runbook (accounts, DNS, secrets, CD, launch checklist).
- [README.md](README.md): the project overview and case study (for the owner's portfolio).
- [docs/self-host.md](docs/self-host.md): running it on your own machine (`deploy/selfhost`).

## What's done

Roadmap Steps 0–10 and 12 are built, tested, and committed, and Step 11 is done as far as code goes. One or more commits per step:

| Step | What it added                                                                                                                  | Commit(s)                                             |
| ---- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| 0    | Monorepo (pnpm, Turborepo), lint/format/typecheck, docker-compose, CI                                                          | `0c51fea`                                             |
| 1    | Domain core: recurrence, chore state machine, capacity-based scheduling                                                        | `29ff9b4`                                             |
| 2    | API foundation: database, auth, families, kid profiles with PINs, invites                                                      | `9fc84c6`                                             |
| 3    | Chores, planning, submissions, reviews (with the verification spec adopted in `d87a515`)                                       | `5f6fa9d`                                             |
| —    | Rename to Titan Household, branding, icon SVGs                                                                                 | `2428452`, `d0ccfe0`                                  |
| 4    | Background jobs: rolling planning, late marking                                                                                | `afe8169`                                             |
| 5    | The app: sign-in, Today view, kid-phone pairing, shared-device mode                                                            | `00ee56f`, `20f6768`                                  |
| 6    | Parent tools: chore editor, review queue (swipe), week view, daily time                                                        | `7fc63b4`, `3d81ca5`                                  |
| 7    | Photo proof, reference photos, pin mark-up, 90-day photo cleanup                                                               | `4fd7a64`                                             |
| 8    | Rewards: money or points, ledger, payouts, catalog, redemptions, job board                                                     | `291135b`                                             |
| 9    | XP, levels, streaks with saves, badges, family goal                                                                            | `de8500e`                                             |
| 10   | Notifications: in-app inbox, 7:30 AM daily digest, instant pushes, settings                                                    | `8b1417f`                                             |
| 11   | Deploy prep (code only): container, production config checks, web cookie sign-in, bucket setup, push receipts, EAS config      | `9658555`, `6f1f84b`, `17ae521`, `6b6b1a8`, `87a38c2` |
| —    | Rename Titan to Tenara: Tenara Family (this app), Tenara Team, Tenara Focus; `@tenara/*` packages; artwork unchanged           | `4e641ba`                                             |
| —    | Rename Tenara to Trevana (trademark risk): Trevana Family, Team, Focus; `@trevana/*`; domain `trevana.app`                     | the Trevana rename commit                             |
| 12   | Starter chore list by room and age; 4-step setup; Basic vs Pro with a 14-day trial and RevenueCat; home-screen widgets         | `dd06c6d`, `84f8e83`, `1a1aee2`, `21239f4`, plus docs |
| 13.1 | Web-only: `apps/mobile` → `apps/web`, native code removed (widgets, Expo push, secure storage); Pro `widgets` → `textMessages` | `032056d`                                             |
| 13.2 | Installable web app (PWA): manifest and icons, service worker with an offline shell, install card, icon badge                  | `0a157ea`                                             |
| 13.3 | One-tap sign-in links (`/go/<token>`), "Email me a sign-in link", email confirmation, email via Resend (dev outbox)            | `8953097`                                             |
| 13.4 | Daily email digest (chore names, one-tap link, one-click unsubscribe) and Web Push replacing Expo push; delivery settings      | `7b8cc02`                                             |
| 13.5 | Daily texts on Pro (Twilio): number with consent and a code, STOP/START webhook, digest by text                                | `c22d74d`                                             |
| 13.6 | Stripe replaces RevenueCat: Checkout, billing portal, signed webhook, gifts (`grant:pro`)                                      | `e42ceb8`                                             |
| 13.7 | Launch polish: deploy workflow, Sentry (optional), the public read-only demo family, README case study, deploy runbook         | the Step 13 part 7 commit                             |
| —    | After Step 13: gift codes, ntfy notifications, self-hosting (`deploy/selfhost`)                                                | `3b3e097`, `2d9b12a`, `1bedc70`, `03b6ed2`            |
| —    | Family members: remove someone, switch kid/parent, give a kid profile its own login (one-time code)                            | `d41c2ab`                                             |
| —    | New look "Starlight": dark night-indigo theme, gold buttons, Unbounded + DM Sans, icon recolored                               | `72c6152`                                             |
| —    | Change password, and the forgot-password path through an emailed sign-in link                                                  | `804ab85`                                             |
| —    | "Forgot your password?" on the sign-in screen (a reset link), and app feedback (Me > Send feedback)                            | `08fdd3b`                                             |
| —    | Tighter Basic for new families (2 kids, 7 days, 20 starter chores, badges and goal on Pro); existing families keep Basic 1     | the tighter-Basic commit                              |

Verification for Step 13 part 7: format, lint, typecheck, build, and `export:web` pass; 685 unit and API tests (domain 315, API 262, app 97, contracts 5, tokens 4) and 15 Playwright web tests pass (the new one tries the demo: Today, Review, and a refused change). The deploy workflow can only really run once the owner adds the GitHub secrets. Step 13 part 6: Stripe's webhook signature check is tested with the real Stripe SDK; a real test-mode purchase needs the owner's Stripe account. Part 4: real Web Push was checked by hand in Edge.

Verification for Step 12: format, lint, typecheck, and build pass; 621 unit and API tests (domain 297, API 227, app 88, contracts 5, tokens 4) and 10 Playwright web tests pass. `expo prebuild` generates the Android widget; the iPhone widget target can only be generated on macOS (EAS).

Verification for Step 11: The production Docker image was built and run locally against Postgres with `NODE_ENV=production`: migrations, `/health`, sign-up, and a clean SIGTERM shutdown all work. GitHub Actions passed on the earlier pushes; it now also builds the Docker image and the web export.

## In progress

- **Step 13 (web-only) is done in code.** What's left is the owner's accounts and launch steps below.
- **Waiting on a decision: R2 or S3 for photos.** Cloudflare R2 doesn't support presigned POST uploads, which the app uses today. Choosing S3 needs no code change. Choosing R2 needs a small switch to presigned PUT (sign the content type and length; the bucket CORS rule already allows PUT).

## What's next

**Needs the owner's accounts or decisions** (in the order of docs/deploy.md):

1. Register `trevana.app` (docs/deploy.md step 1).
2. Neon, S3 (or R2, after the PUT switch), Resend (with DNS records), Stripe (test mode first), and optionally Twilio (toll-free verification can take a week or more; texts can launch later).
3. Fly.io (`fly launch`, secrets, `fly deploy`) and Cloudflare Pages; then the GitHub `production` environment's secrets, so every green `main` deploys itself.
4. Sentry (optional) and an uptime monitor.
5. Before launch: try it on real phones, a privacy policy and terms, final icons, and the trademark search on "Trevana".

**Known gaps and small follow-ups:**

- **Not built yet:** account deletion (the privacy policy should offer it; today it needs a database operation), and links to the privacy policy and terms inside the app (once those pages exist).
- **Untested on real phones:** the web app hasn't been tried in phone browsers yet: camera uploads, swipe gestures, and the vibration on approval (Android only).
- **Plans:** the app shows PRO badges and the API answers `PRO_REQUIRED`, but a locked control doesn't yet open the Pro screen on its own; the parent sees the API's message and the badge. Members added during the trial stay after it (Basic only blocks adding more).
- **Missing app screens:** editing a catalog reward (the API supports it), paying out an old money balance after switching to points (the app offers only a correction), and ending a family goal early (starting a new one replaces it).
- **Two demo families:** `db:seed` (Mom, Dad, Billy, Sally; for local development, sign in with a password) and the public demo (`modules/demo`, the Riveras; "Try the demo", read-only, rebuilt nightly). They're separate on purpose.
- **Some tests can't run in CI:** the storage tests skip in CI because there's no storage server there, and the end-to-end tests need a built API and web app running locally.

**After the MVP** (recorded in the plan): freehand drawing and voice notes in photo review; an Alexa skill; a parent-controlled wish list of real products as rewards.

## Things that will trip you up

- **Windows and PowerShell 5.1:**
  - Don't round-trip source files through `Get-Content`/`Set-Content`; they mangle UTF-8.
  - Write commit messages to a file and use `git commit -F`.
  - In each PowerShell command, refresh `PATH` from the Machine and User values.
- **pnpm minimum release age (strict):** new dependency versions must be at least two weeks old. Pin an older version rather than adding exclusions.
- **Migrations that drop data:** `prisma migrate dev` refuses to run without an interactive terminal when a change could lose data. The workaround is in CLAUDE.md.
- **Local storage is RustFS** (`rustfs/rustfs:1.0.4`), because MinIO no longer publishes images. Start it with `pnpm db:up`. In development the API signs photo URLs with this computer's Wi-Fi address so phones can reach them, preferring 192.168.x over VPN addresses.
- **End-to-end tests:** rebuild the API before running them; a stale `dist` fails in confusing ways. Serve the web build with `pnpm --filter @trevana/web serve` (it has the SPA fallback; `expo serve` 404s on deep links). Person switching is rate-limited per account (10 a minute), and sign-up per IP (10 a minute): running the suite twice back to back can hit it, so wait a minute.
- **Production mode locally:** `NODE_ENV=production` makes the API refuse development secrets and http URLs. To try the image, use an env file like `apps/api/.env.production.example` with throwaway values and https placeholders, and `host.docker.internal` for local Postgres.
- **Test families are Pro:** `t.createFamily()` gives each test family a promotional subscription, so feature tests don't depend on the trial. Plan tests pass `{ plan: "TRIAL" | "BASIC" }`.
- **Old local servers:** stopping a background `pnpm start` can leave the `node` process holding port 3000 (or 8081). End-to-end tests then hit the old build. Check with `netstat -ano | grep :3000` and end that process.
- **Web Push in tests:** Playwright's usual browser contexts are private windows, where Chromium never allows push; use `chromium.launchPersistentContext` (a normal profile) to try it. The local API has no VAPID keys unless you set them, so the settings screen says notifications aren't set up.
- **Service worker on localhost:8081:** opening a production build (`pnpm --filter @trevana/web serve`) registers `sw.js` for that origin, and the dev server (`pnpm --filter @trevana/web dev`) uses the same port. If the dev app looks stale, unregister the worker (browser dev tools, Application, Service workers) or use a private window.
- **Web sign-in cookie:** it's scoped to `/v1/auth`. In browser tools and Playwright, look it up for an `/v1/auth/...` URL, not the API root.
- **The rules that matter most** (details in CLAUDE.md):
  - Business rules live only in `packages/domain`.
  - Change chore status only through `transition()`.
  - Rewards, XP, and badges are written only by `onApproved`.
  - Notifications are created only by `notify()` and sent only by jobs.
  - The app never decides permissions; it shows what the API allows.
  - Plan limits live only in `packages/domain/src/plans.ts` and are enforced only through `modules/plans`.
