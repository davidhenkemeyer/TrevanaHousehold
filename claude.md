# Trevana Family - Project Scope & Guidelines

## Overview

**Trevana Family** ("Building Habits, Together.") is a family chore and habit app: recurring tasks, assignments, review, and completion history. It's the first app of the **Trevana suite** (with Trevana Team and Trevana Focus), which will share a common core, the Trevana Engine. See [docs/trevana-suite.md](docs/trevana-suite.md). Packages use the `@trevana/*` npm scope. The domain is `trevana.app` (web app at `trevana.app`, API at `api.trevana.app`).

**Trevana Team** (office teams: recurring work, tasks, review, optional sprints) is being built alongside it in this repo: `apps/team-web` at `team.trevana.app`, on the same API and account (one login for both apps). Design, decisions, and progress: [docs/trevana-team.md](docs/trevana-team.md).

**Trevana Focus** (one person's own goals: weight, workouts, spending, reading, habits; an AI coach comes in stage 2) is built the same way: `apps/focus-web` at `focus.trevana.app`, on the same API and account. Design, decisions, and progress: [docs/trevana-focus.md](docs/trevana-focus.md).

**It ships as a web app only** (decided November 2026; see the plan's Step 13): an installable PWA, with no iOS or Android store apps. A daily email (free) or text (Pro) with a one-tap sign-in link brings people into the web app, and Web Push covers instant alerts. Subscriptions are sold with Stripe.

## Core Requirements for Claude

- Default to **Plan Mode** before implementing major features or structural changes.
- Keep code clean, well-commented, and robust against edge cases.
- Follow existing patterns established in the workspace.
- The MVP plan and roadmap live in [docs/mvp-plan.md](docs/mvp-plan.md). Keep it current when a decision changes.

## Project specification and notes

- Concept: A family app (used mostly from phones) that assigns recurring chores (daily, weekly, monthly, quarterly, annual) across family members, with automatic scheduling based on each person's capacity to work on a given day — so parents get more, young kids get less. Includes notifications, a daily view of what's due, photo proof of completion, and a reward system.
- Targets: a web app that works on any phone or computer, installable to the home screen. (Native iOS/Android apps were built through Step 12 and removed in Step 13; they're in git history.) Later: Alexa and other home voice assistants.
- Design doc (written a few years ago): https://docs.google.com/document/d/1NUgHOPljbSg3imJQP0QCEWl8fTwJYWRAwgRPFyA8NKY/edit?tab=t.0#heading=h.1dhklcnv7cfk
  - It predates the current stack (it assumed Python/FastAPI/MySQL). Its chore state machine, notification list, and family/PIN model still apply; see the plan for deliberate changes (e.g. "late" is a flag, not a status; the family PIN became per-kid PINs).
- Parent Verification & API Specification: https://docs.google.com/document/d/1aVgNC2rhS3Ta8D6B6T9meMqAREGB4k2EIgxjSCcQ6Ys/edit
  - Defines the approval queue, submissions, rework vs. reject, checklists, reference photos, and photo mark-up. The plan's "How the verification spec was adopted" section lists what was taken as-is and what was adapted (identity comes from the token, never the body; camelCase, family-scoped routes).
- Branding Suite (brand, design tokens, icons, behavioral design principles; the doc still uses the old suite name, Titan): https://docs.google.com/document/d/1845bT79N69Hj7VzUnIxRvsugfV8-VF1yaMyqRngnZEQ/edit
  - Its principles are product rules, not just style: routine chores earn XP while extra jobs earn coins (by default), never deduct earned progress as punishment, no sibling leaderboards, daily-digest notifications by default. See the plan's "Branding and behavioral principles".
- Rewards are customizable per family: real money, points, or none, plus optional gamification (XP, levels, badges) that works with any of them. See the plan's "Rewards & gamification".

## Tech stack (decided)

- **Monorepo:** pnpm workspaces + Turborepo. Node >= 24 (dev machine runs Node 26).
- **App:** Expo Router + react-native-web, built as a static single-page web app (`apps/web`, `export:web`; Team's is `apps/team-web`). Only the web platform is supported; don't add native-only modules. Shared components, the HTTP client, and the session manager live in `packages/ui` (`@trevana/ui`; `@trevana/ui/client` is the part without React Native, for pure code and tests).
- **API:** Node + Fastify 5 + Zod 4 via `fastify-type-provider-zod`. Request/response schemas live in `packages/contracts`. (ts-rest was dropped: unmaintained, Zod 3 only.)
- **DB:** PostgreSQL 16 via Prisma 7 (driver adapter `@prisma/adapter-pg`, config in `apps/api/prisma.config.ts`). Jobs via pg-boss (Step 4).
- **Auth:** argon2id password/PIN hashes (`@node-rs/argon2`), 15-min HS256 access JWTs (`jose`), rotating single-use refresh tokens stored as SHA-256 hashes. The web app gets its refresh token as an httpOnly cookie (`trevana_rt`, path `/v1/auth`) instead of in JSON.
- **Storage / push:** S3-compatible photo storage (RustFS locally, pinned in docker-compose; MinIO no longer publishes images); Expo Push Notifications.
- **Payments:** Stripe (the `stripe` SDK on the server; Checkout and the billing portal are Stripe's own pages, so the app holds no payment code). **Email:** Resend. **Texts:** Twilio. **Browser notifications:** Web Push (`web-push`).
- **Deploy:** `apps/api/Dockerfile` (Node 24, built from the repo root) and `fly.toml` (migrations as the release command); the web build is static, on Cloudflare Pages. `.github/workflows/deploy.yml` ships `main` after CI (API, then the three web apps, each its own Pages project). The runbook is [docs/deploy.md](docs/deploy.md); the portfolio overview is [README.md](README.md).
- **Pinned on purpose:** TypeScript `~6.0` (typescript-eslint doesn't support TS 7 yet). Prisma `7.10.1` (npm's `latest` tag points at an 8.0 release candidate). Prisma 7 officially lists Node 20/22/24 but works on 26.

## Architecture rules

- **All business rules live in `packages/domain`** (pure TypeScript, no I/O: no DB, network, or clock reads; pass `now` in explicitly). The API enforces them; the app never re-implements them. That way an Alexa skill can be just another API client.
- `packages/contracts` holds every request/response Zod schema. Changing one is changing the public API.
- Each API module (`apps/api/src/modules/<name>/`) has `routes.ts` (HTTP + schemas only) → `service.ts` (logic + Prisma queries), with `*.test.ts` alongside. Services take a `Deps` object (`db`, `config`, `accessTokens`, `now`) and never call `new Date()` directly.
- Services throw `AppError` (see `apps/api/src/errors.ts`) with a stable `code`; every error response is `{ error: { code, message, details? } }`.
- Family-scoped routes authorize via `requireMember` / `requireParent` (`modules/access.ts`). Non-members get 404, not 403.
- Database rows become API responses only through `modules/dto.ts` (accounts/families) and `modules/instances/views.ts` (chores), so hashes can't leak and shapes stay consistent.
- **The app never decides permissions.** Buttons come from each instance's `availableActions`, PIN prompts are hints, and the API enforces everything. Shared-device rules: a parent switches to a kid freely; switching to a parent always needs that parent's PIN; kids' own phones are set up with one-time pairing codes.
- App screens use the components in `apps/web/src/components` and colors/type from `@trevana/tokens` (via `src/theme.ts`); no hard-coded hex values in screens. Trevana Family's theme is **Starlight** (dark: night indigo, gold buttons; Unbounded headings, DM Sans text). Text on a button uses `colors.onPrimary` (dark, on gold); text on a gradient header uses `colors.onGradient` (white). Emails stay light (`packages/domain/src/emails.ts`).
- Every swipe gesture has a visible button that does the same thing (mouse, keyboard, screen readers). On the web, ignore taps that end a drag (see `features/review/ReviewCard.tsx`).
- The API lists CORS methods explicitly (`app.ts`). A new HTTP method needs adding there, or the web app can't call it.
- **Photos:** clients never send or receive storage keys. They upload with a form from `POST /uploads` and refer to the photo by `uploadId`; responses carry signed URLs, made only in `instances/views.ts` (`photoSigner`) and the chore DTO. Storage is `Deps.storage` (`lib/storage`); tests use the in-memory fake (`t.storage`, `t.uploadPhoto`), so CI needs no storage server. Check uploads (`checkUploads`) outside transactions and claim them (`claimUploads`) inside.
- **Rewards:** balances are never stored; they're sums over `LedgerEntry`, per member and currency. Entries are only added: chore rewards by `modules/rewards/hooks.ts` (`onApproved`), everything else by `modules/rewards/service.ts`. An amount only goes down through a payout, a redemption, or a correction (which needs a note). Spending points locks the member's row first. The arithmetic and formatting live in `packages/domain/src/rewards.ts`.
- **XP and badges:** written only by `onApproved` (`modules/rewards/hooks.ts`), inside the approval transaction; never deducted or removed. Streaks are computed from history (`modules/progress/history.ts`), never stored. Rules (XP formula, level curve, streaks, badges) live in `packages/domain/src/gamification.ts`. Kids see only their own progress; there is no leaderboard.
- **Notifications:** created only with `notify()` (`modules/notifications/service.ts`), inside the caller's transaction; it never sends anything and never tells the person who caused the event. Only the jobs (`jobs/notifications.ts`) send: browser notifications through `Deps.push` (Web Push; tests use `t.push`) and emails through `Deps.email`. The digest goes to each channel a person has on (`channels` in their prefs); instant alerts go to their browsers, or by email to a parent no browser reached. Emails go only to confirmed addresses and always carry a one-tap link (`createLink`) plus one-click unsubscribe (`lib/unsubscribe.ts`: a signed token, the `List-Unsubscribe` headers, and the web app's `/unsubscribe` page). Kinds, defaults, channels, quiet hours, and wording live in `packages/domain/src/notifications.ts` and `emails.ts`.
- **Daily texts (Pro):** only through `Deps.sms` (`lib/sms`: Twilio in production; the in-memory outbox in development, at `GET /v1/dev/texts`, and in tests as `t.sms`). A number becomes a user's only after its 6-digit code is entered (`modules/texts`), with the consent wording stored (`SMS_CONSENT_TEXT`); codes are limited per account and per number. The digest job texts only Pro families (`textsAllowed`), confirmed numbers, and people who haven't replied STOP. STOP/START arrive at `POST /v1/sms/twilio`, checked against Twilio's signature over `API_URL`; a send Twilio refuses as unsubscribed (21610) also records the STOP. Wording, keywords, and phone rules live in `packages/domain/src/texts.ts`; texts stay plain ASCII to fit 160-character segments. Without Twilio settings, texts show as not available.
- **ntfy:** only through `Deps.ntfy` (`lib/ntfy`; `t.ntfy` in tests), and only when `NTFY_URL` is set. Each person who sets it up gets a long random topic (`User.ntfyTopic`); the jobs publish the digest and instant alerts there (an instant one reaching ntfy counts as reaching the person, like a browser). Messages open plain app pages, **never one-tap sign-in links**: on a public server, a topic's name is all it takes to read it. The settings' "Send a test" is the one notification sent from a request (rate-limited).
- **Web Push:** a browser registers its subscription with `POST /v1/me/push-subscriptions`; only the browsers' push services are accepted as endpoints (`isPushServiceEndpoint`), because the server sends requests there. Subscriptions a push service reports gone (404/410) are deleted at send time. Keys come from `VAPID_*` (`pnpm --filter @trevana/api push:keys`); without them nothing is pushed and the app says so. Changing the key pair cuts off every existing subscription.
- **Job board:** `OPEN` chores create occurrences with `board: OPEN` and no assignee. `claim` / `release` go through `transition()` like any action; never change `board` or assignees for them anywhere else. Unclaimed jobs expire (`expireOpenInstance`), they don't go late.
- **Missed chores:** an outstanding occurrence (`LATE_ELIGIBLE_STATUSES`) becomes `EXPIRED` once a newer occurrence of the same chore is available (`shouldExpireSuperseded`, `packages/domain/src/lateness.ts`). The only writer of `EXPIRED` is `expireSupersededInstance` (`modules/instances/transitions.ts`), run by `expireSupersededInstances` before late marking in the `mark-late` job. PENDING_REVIEW, one-off chores, and job-board jobs never expire this way. It sends nothing and never touches the ledger or XP.
- **Completion stats and targets:** each person's chores done on time, done late, and missed, this week and this month, are computed from history in `memberHistory` (`modules/progress/history.ts`) with `classifyOccurrence` / `completionStats` (`packages/domain/src/completion.ts`), never stored, and returned in `/progress` (kids see only their own; nobody is ranked). A parent sets a person's monthly target (`Membership.completionTarget`, 50–100 in steps of 5) through the member PATCH. The month and targets are Pro (`completionTargets`); on Basic a target is kept but hidden, and clearing one is always allowed. The target lives only in progress, never in the member list every kid can read.
- **Web tokens:** requests from the web app send `X-Trevana-Client: web`. Routes that issue tokens pass them through `deliverTokens()` (`plugins/webSession.ts`), which turns the refresh token into the cookie; refresh and logout read it with `presentedRefreshToken()`. The web app never stores a token in `localStorage` (`persistable()` in `auth/session.ts`). Services return `IssuedAuth`/`IssuedTokens` (always with the refresh token); only the route decides where it goes.
- **One-tap links:** every link in an email or text is a `MessageLink` made with `createLink()` (`modules/auth/links.ts`): a hashed, single-use, expiring token for one user and one allowed app path (`isLinkPath`, `packages/domain/src/links.ts`), never a raw URL. The web app's `app/go/[token].tsx` POSTs it to `/v1/auth/link` (never a GET, so email scanners can't use links up). A link sent by email also confirms that address (`User.emailVerifiedAt`); daily emails go only to confirmed addresses.
- **Changing a password:** `GET`/`POST /v1/auth/password` (`modules/auth/password.ts`), under `/auth` so the web app's sign-in cookie identifies the session. The current password is required, except within 15 minutes of a session started from an emailed link (`RefreshToken.linkSignInAt`, carried through refreshes; `canSkipCurrentPassword` and `PASSWORD_RESET_PURPOSES` in `packages/domain/src/links.ts`); that's the forgot-password path: "Forgot your password?" on the sign-in screen (`POST /v1/auth/password-reset`, always 202) emails a `PASSWORD_RESET` link that opens `/password` directly. A change signs out every other session, cancels unused emailed links, keeps this session, and emails a notice to a confirmed address. The app shows the current-password field from the API's `needsCurrentPassword`.
- **App feedback:** Me > Send feedback (`POST /v1/feedback`, `modules/feedback`). Saved first (`Feedback`), then emailed to `FEEDBACK_TO` with Reply-To the sender; still saved if email is off or fails. Signed-in people with an email only (not kid profiles), 10 a day each. Kinds and limits in `packages/domain/src/feedback.ts`.
- **Email:** sent only through `Deps.email` (`lib/email`: Resend in production; the in-memory outbox in development, readable at `GET /v1/dev/outbox`, and in tests as `t.email` with `t.lastLinkToken(to)`). Wording and HTML live in `packages/domain/src/emails.ts`, with inserted text escaped.
- **The public demo:** "The Riveras" (`modules/demo`), built by `resetDemo()` through the real services, at API start-up if missing and nightly (with the cleanup job). Demo users have `User.isDemo`; the authenticate hook refuses every change they make (`DEMO_READ_ONLY`) except switching person and marking the inbox read. Demo addresses aren't confirmed, so nothing is emailed. Deleting a family needs the order `resetDemo` uses (chores, ledger, redemptions, then the family), because several rows point at memberships without cascading.
- **Error tracking:** only through `reportError()` (`lib/errorTracking.ts`, Sentry when `SENTRY_DSN` is set): unexpected 500s (from the error handler) and failed jobs, tagged with the route pattern or job name. Never send full URLs (they can hold tokens), request bodies, or personal data.
- **Installable app (PWA):** the service worker (`apps/web/public/sw.js`, hand-written) caches only same-origin pages and hashed assets, never the API, so data is always live; bump its `VERSION` when its precache list or rules change. It's registered only in production builds (`startPwa()` in `features/pwa/pwa.ts`). Brand colors in the manifest come from `@trevana/tokens` via `pnpm --filter @trevana/web icons`; don't hand-edit `manifest.webmanifest`. The icon badge is set from the Today screen (`badgeCount`).
- **Landing pages:** each app's `(app)/_layout.tsx` shows its landing page (`LandingPage` in `@trevana/ui`, words in `src/features/landing/content.ts`) only to a signed-out visitor at exactly `/` in a tab that never had a session; every other signed-out path goes to `/sign-in`, so deep links (`/go/<token>`, `/join/<token>`) are unchanged, and explicit sign-outs `router.replace("/sign-in")`. Limits and trials come from the plans modules; prices are constants in `content.ts` (Family's are tested against the terms). The video, poster, and screenshots are in each app's `public/landing/`, published by `render.mjs --publish` (`marketing/videos/README.md`); service workers never cache `/landing/`. Link previews are the `og:`/`twitter:` tags in each `public/index.html`.
- **Plans (Basic vs Pro):** limits, features, the trial, and what pauses when Pro ends live only in `packages/domain/src/plans.ts`. The API enforces them only through `modules/plans/service.ts` (`requirePro`, `requireRoomFor`, which throw `PRO_REQUIRED`) and the downgrade helpers (`photoRequired`, `earnsCoins`, `boardOpen`, `historyStart`) at the places they apply. Pro ending never deletes or deducts anything; turning a Pro setting off is always allowed. Basic is versioned (`BASIC_TERMS`, `Family.basicTerms`): new families get Basic 2 (2 parents, 2 kids, 7 days of history, 20 starter chores, no badges or family goal); families made before December 2026 keep Basic 1 (3 kids, 30 days, badges, the full starter list) for good. `allows(plan, feature)` and `limitsFor(plan)` read the family's terms; never use `PLAN_LIMITS.BASIC` for a family. On Basic, new badges aren't awarded (earned ones stay) and the family goal is hidden and doesn't complete (`onApproved`, `getProgress`); both come back with Pro. The Basic starter list is the suggested chores (`isBasicStarter`). The app shows locks from `family.plan` (`ProBadge`) and never decides. Test families are Pro unless `t.createFamily(parent, name, { plan, basicTerms })` says otherwise.
- **Billing:** each family is one Stripe customer (`Family.billingCustomerId`, made at its first checkout), so any parent's purchase covers the family and any parent can manage it. `Subscription` rows are written only by `modules/billing/service.ts`: `syncSubscription` asks Stripe through `Deps.billing` (after Checkout and on every webhook; the webhook body only says whom to look up, and its signature is checked over the raw body), and `grantPro` writes gifts (`PROMOTIONAL`, `pnpm --filter @trevana/api grant:pro <familyId> <YYYY-MM-DD>`), which outlast whatever Stripe says. **Gift codes** (`GiftCode`, `pnpm --filter @trevana/api gift:code --days N [--uses N] [--expires YYYY-MM-DD] [--note ...]`) give a family free Pro for N days when a parent redeems one on the Pro screen; only the code's SHA-256 is stored, each family can use a code once, uses are claimed with a conditional update, and days stack onto a running gift (`giftEndsAt`). Discounts are Stripe promotion codes (Checkout accepts them; a 100%-off code needs no card). Which Stripe subscription counts is `pickSubscription` (`lib/billing/stripe.ts`). Tests use the in-memory fake (`t.billing`; webhooks signed with `FAKE_WEBHOOK_SIGNATURE`).
- **Family members:** removing someone (`DELETE .../members/:id`) deactivates the membership (history, ledger, and XP stay), re-plans their untouched chores, and signs them out if they belong to no other family; a family always keeps a parent (`LAST_PARENT`). Only people with a login (email and password) can be parents (`ROLE_REQUIRES_LOGIN`); a parent gives a kid profile its own login with a one-time code (`PairingCode` with `purpose: LOGIN`, 30 minutes, `POST .../members/:id/login-code`), which the kid redeems at `POST /v1/auth/claim` (the web app's `/claim`), keeping the same user and history. Device and login codes are never interchangeable.
- **Starter chores:** templates are data in `packages/domain/src/starterChores.ts`; adding them goes through `modules/chores/starter.ts`, which pools each chore to members old enough and skips templates the family already has (`Chore.templateId`).
- **Self-hosting:** `deploy/selfhost` (compose: Postgres, RustFS, the API, and Caddy serving the web app with `/v1` passed through on one address; guide in [docs/self-host.md](docs/self-host.md)). `SELF_HOSTED=true` makes Stripe, Resend, and VAPID optional in production and creates the photo bucket on start; secrets and https are still required. The web image is built with `EXPO_PUBLIC_API_URL=same-origin`. **What the server can do** is `GET /v1/features` (`useServerFeatures()` in the app): screens hide email, payments, texts, and notification options the server doesn't have. A new optional service should get a flag there.
- **Usage numbers (the owner's):** `modules/usage` counts, read-only, from data the apps already keep: new accounts, active people (sessions renewed in the window; refresh tokens are never deleted), sign-ins (sessions not replacing another), and per app (Family chore actions, Team task events, Focus check-ins and entries), leaving the demo out. It reads Family, Team, and Focus tables directly but imports none of their modules. The daily summary (`jobs/usage.ts`, 13:00 UTC) and hourly sign-up alerts (`SIGNUP_ALERTS=true`) go only to `USAGE_REPORT_TO`; unset, nothing is sent (self-hosted servers never email us). Add nothing that tracks people beyond these counts.
- **Privacy policy and terms:** `apps/web/src/features/legal/content.ts` (shown at `trevana.app/privacy` and `/terms`; they cover all three apps, and Team's and Focus's sign-up screens link there through `AgreementNote` in `@trevana/ui`). They describe what the code does: when a change collects something new, shares with a new service, or changes how long something is kept or what a plan costs, update them and their effective date in the same change. `LEGAL_DETAILS` holds the owner's details (bracketed until filled in).
- **Production config:** `loadConfig()` refuses development secrets and non-https origins or photo URLs when `NODE_ENV=production`. A new required production setting belongs in `productionProblems()` and `.env.production.example`.
- **Never update a chore instance's `status` directly.** Use `transition()` in `modules/instances/transitions.ts`: it applies the domain rules, rejects stale concurrent updates, writes the audit event, and releases rewards.
- Planning (`modules/instances/generate.ts`) is idempotent. After anything that changes who should get what, call `replanUntouched()`; it only replaces occurrences nobody has touched.
- **Shared UI theming:** components in `packages/ui` import `@trevana/app-theme`, which each app maps to its own `src/theme.ts` (`metro.config.js`, `tsconfig.json` paths, `vitest.config.ts` alias). It must export `appName`, `theme`, `colors`, `typography`, `spacing`, `radii`, `shadows`, `interaction`, and `cardShadow`. Theming is a build-time choice, so styles created when a file loads are already right.
- **Refresh races:** a refresh token rotated in the last 30 seconds, whose replacement is still in use, gets a sibling pair instead of triggering reuse detection (`REFRESH_RACE_GRACE_MS`, `modules/auth/sessions.ts`): two tabs, or Family and Team sharing the cookie. Logged-out tokens and sessions ended on purpose are never revived.
- **Trevana Team (separate product, shared account):**
  - Rules live only in `packages/team-domain` (roles, the task state machine, plans, time tracking, emails; pure, `now` passed in). Schemas live in `packages/team-contracts`. Routes are under `/v1/team` in `apps/api/src/modules/team`.
  - Team tables (`Workspace`, `WorkspaceMember`, `Team`, `TeamMember`, `WorkspaceInvite`, `Task`, `TaskAssignee`, `TaskComment`, `TaskEvent`, `TimeEntry`) point at `User`, never at Family tables. Team code never imports Family modules, and Family code never imports Team modules (both may use `lib/*` and the auth modules).
  - Access: `requireWorkspaceMember` / `requireWorkspaceManager` / `requireWorkspaceAdmin` (`modules/team/access.ts`). Non-members get 404 (`WORKSPACE_NOT_FOUND`). A workspace always keeps an admin (`LAST_ADMIN`).
  - **Never update a task's `status` directly.** Use `transitionTask()` (`modules/team/transitions.ts`): it applies the domain machine, checks the version (`STALE_TASK`), assigns whoever takes unassigned work, writes the `TaskEvent`, and turns a send-back note into a comment.
  - Team rows become responses only through `modules/team/views.ts`. Time entries: each person sees only their own, plus every task's total. With `Workspace.timeTracking` off, totals hide and new entries are refused (`TIME_TRACKING_OFF`), and logged time is kept.
  - Plans: Free (5 people, pending invites count; 1 team; 30 days of history) and Pro (a 30-day trial; Stripe per seat later), in `team-domain/src/plans.ts`, enforced only in `modules/team/plans.ts`.
  - Account emails name the app they came from: `POST /v1/auth/password-reset` and `POST /v1/auth/password` take `app: "family" | "team"` (Family by default), and `createLink(..., { app })` / `appUrlFor()` (`modules/auth/links.ts`) point the link at that app's `/go/<token>`. Team has its own `/go`, `/forgot-password`, and `/password` pages.
  - Invitations email `TEAM_APP_URL/join/<token>` (hash stored). Accepting needs the invited address. `TEAM_APP_URL` defaults to `team.` plus APP_URL's host (`:8082` on localhost).
  - No per-person productivity rankings anywhere.
  - The Team web app adopts the shared sign-in cookie when it has no session of its own (`AppProvider`).
  - Pages keep a phone-width column (`<Screen>`, 640px); side-by-side layouts such as the board pass `width="wide"` (1440px) and size their columns from their own measured width (`boardColumnsPerRow`: 4, 2, or 1).
  - **Sprints** (Pro feature `sprints`, plus `Team.sprintsEnabled`; turning on needs Pro, off is always allowed and keeps everything): `modules/team/sprints.ts` is the only writer of `Task.sprintId`, `Task.backlogRank`, `Task.carriedOverFrom`, `Sprint`, and `SprintEntry`; the one exception is `createTask` giving a new task its rank (`number * RANK_STEP`). A sprint goes `PLANNED → ACTIVE → COMPLETED`, one active per team (`SPRINT_ALREADY_ACTIVE`). Managers plan, start, and finish; finishing is a button, never a job, and never changes a task's `status`: done tasks are recorded, open ones carry into the next planned sprint (or a new one) with a "Carried over from Sprint N" note. Burndown and velocity are computed from `SprintEntry` rows (`burndown`, `velocity` in `team-domain/src/sprints.ts`), never stored, and only for the team, never per person. Moving a task to another team takes it out of its sprint (`leaveSprint`). The backlog is ordered with buttons (`moveInBacklog`, a midpoint rank), not dragging.
  - **Workload and time off** (Pro feature `workload`): `planWorkload` in `team-domain/src/workload.ts` (capacity is a fifth of the weekly hours per weekday, from today, less time off; each open task's remaining estimate is split between its assignees in its due week, overdue in this week, undated sprint work over the sprint's remaining workdays), loaded by `modules/team/workload.ts`. Everyone in the workspace sees it; it shows planned hours, never performance. `TimeOff` keeps only dates (shown as "Away"), never a reason; people manage their own, managers anyone's, and removing it needs no Pro.
  - Tests: `modules/team/team.test.ts`, `modules/team/sprints.test.ts`; e2e: `pnpm --filter @trevana/team-web e2e`.
- **Trevana Focus (separate product, shared account):**
  - Rules live only in `packages/focus-domain` (goal shapes and validation with safety limits, progress and pace lines, streaks and freezes, plan steps, plans, templates, the daily email; pure, `now` passed in). Schemas live in `packages/focus-contracts`. Routes are under `/v1/focus` in `apps/api/src/modules/focus`, scoped to the signed-in person: someone else's goal, step, or entry is 404 (`GOAL_NOT_FOUND`, ...).
  - Focus tables (`FocusProfile`, `FocusGoal`, `FocusGoalChange`, `FocusPlanItem`, `FocusCheckIn`, `FocusEntry`) point only at `User`. Focus code never imports Family or Team modules, and they never import Focus.
  - Adults only: the profile is created by `PATCH /v1/focus/profile` with `ageConfirmed: true` (`AGE_CONFIRMATION_REQUIRED`), which also starts the 30-day Gold trial. Without a profile, Focus routes answer `FOCUS_NOT_STARTED` and the app shows its welcome screen.
  - **Progress and streaks are computed, never stored** (`progressFor`, `computeStreaks`). Progress always counts from the goal's original start; edits check the version (`STALE_GOAL`) and write a `FocusGoalChange` row each.
  - Check-ins (`POST`/`DELETE /check-ins`) are idempotent and go back at most 7 days (`BACKFILL_DAYS`); a step that counts toward the goal adds or removes its entry in the same transaction. A step with history is retired (its rule ends yesterday), not deleted.
  - Plans: Basic (1 active goal), Silver (3), Gold (5), with a 30-day Gold trial, in `focus-domain/src/plans.ts`, enforced only in `modules/focus/plans.ts` (`GOAL_LIMIT`, `planForProfile`, `goalsPausedByPlan`). The best running plan wins (subscription, gift, trial). **Goals over the limit pause by computation, never by writing:** the oldest N active goals are live (`livePlanGoals`); the rest keep `status: ACTIVE` but are `pausedByPlan`: off Today, the daily email, and streaks, with check-ins refused (`GOAL_PAUSED_BY_PLAN`). Use `loadGoalStateFor` / `isLive` wherever goals are shown or counted.
  - **Focus billing** (`modules/focus/billing`, `lib/billing/focus.ts`, `Deps.focusBilling`; `t.focusBilling` in tests): one Stripe customer per person (`FocusProfile.billingCustomerId`), the shared Stripe key, but Focus's own prices (`STRIPE_FOCUS_*`, all or none), webhook (`POST /v1/focus/billing/stripe`) and portal configuration (plan switching off; switching is `POST /billing/change` in the app). `FocusSubscription` is written only by `syncFocusSubscription` (asks Stripe; the tier comes from the price id via `planForPrice`, an unknown price is no plan plus `reportError`) and the gift functions (`grantFocus`, `redeemFocusGiftCode`; `FocusGiftCode` stores only the code's hash). Gift-code helpers shared with Family are in `lib/giftCodes.ts`. Without the settings, `focusPayments` is false and only gift codes show.
  - Rows become responses only through `modules/focus/views.ts`.
  - The daily email (`jobs/focusDigest.ts`, every 15 minutes) goes to confirmed addresses with the email on and an active goal, at the person's time; its link opens Focus (`createLink(..., { app: "focus" })`) and it carries its own one-click unsubscribe (`focusUnsubscribeToken`, `POST /v1/focus/unsubscribe`). `FOCUS_APP_URL` defaults to `focus.` plus APP_URL's host (`:8083` on localhost).
  - **The AI coach** (stage 2, `modules/focus/coach`): the model is reached only through `Deps.ai` (`lib/ai`: Claude Opus 5.5 via `@anthropic-ai/sdk`, structured output from `coachTurnSchema`, the instructions and the person's context cached; `t.ai` scripted fake in tests, so CI never calls it). Every answer is checked (`coachTurnSchema`, then `checkProposals` in `focus-domain/src/coach.ts`): a failure gets one retry with the problems, a second keeps the reply without the proposal. A proposal becomes a goal only through `createGoal` (`POST .../start`). Facts the coach learns (`FocusProfileFact`) are kept even from a rejected answer, deletable in Me; `noWeightTargets` (a history of disordered eating) rules out weight goals. Every call is logged in `FocusAiUsage` (tokens and cost, never text); message text and facts never go to logs or Sentry. Fair use: `COACH_MESSAGES_PER_DAY`, and each plan's monthly allowance in dollars (`COACH_MONTHLY_ALLOWANCE_MICROS` in `focus-domain/src/plans.ts`, summed from `FocusAiUsage` per calendar month in the person's time zone, checked before every turn); no plan, no coach. Without `ANTHROPIC_API_KEY`, `/v1/features` says `coach: false` and the app hides it. The eval set (`coach/eval`, `pnpm --filter @trevana/api eval:coach`) calls the real model and costs money: never in CI.
  - Theme `themeFor("focus")` (light; Zen Violet and Calming Teal). Tests: `modules/focus/focus.test.ts`, `modules/focus/coach/coach.test.ts`; e2e: `pnpm --filter @trevana/focus-web e2e`.
- Inside a Prisma transaction, run queries one at a time (no `Promise.all` on `tx`): a transaction has one connection. Prisma 7 itself still triggers a `pg` "client.query() while executing" deprecation warning internally; it's harmless on pg 8.

## Layout

```
apps/team-web       Trevana Team's web app (team.trevana.app): app/ (auth) sign-in, sign-up; join/[token];
                    (app) welcome, task/new, task/[id], sprints (backlog & sprints); (tabs) Today, Board,
                    Workload, People, Settings
packages/ui         shared app kit: components (+ Landing.tsx, the landing page), HTTP client, session manager
                    (source, bundled by each app)
packages/team-domain, packages/team-contracts   Team's rules and API schemas
apps/focus-web      Trevana Focus's web app (focus.trevana.app): app/ (auth) sign-in, sign-up; unsubscribe;
                    (app) welcome (18+), goal/new, goal/[id], goal/coach/[threadId], plan; (tabs) Today, Goals, Me
packages/focus-domain, packages/focus-contracts Focus's rules and API schemas
apps/web            the web app (Expo Router + react-native-web, static build)
  app/              routes: go/[token] (one-tap links); privacy, terms (public); (auth) sign-in, sign-up, email-link, forgot-password, pair, claim; (app) onboarding (4-step setup), who, password, feedback,
                    chore/[id], chore-edit/[id] ("new" creates), starter*, pro*, rewards,
                    rewards-settings*;
                    (tabs) Today, Review*, Chores*, Family, Me
                    (* parents only)
  src/api/          one function per endpoint (the HTTP client is in packages/ui)
  src/auth/         this app's session storage and device mode (the session manager is in packages/ui)
  (components)      the UI building blocks are in packages/ui (ui.tsx, forms.tsx, brand.tsx, PinPad, Celebration)
  src/features/landing/  the landing page's words, screens, and prices (content.ts, tested against the terms)
  src/features/     screen logic; the pure parts are unit-tested (today/sections, chores/form,
                    review/queue, week/week, photos/pins + upload, rewards/format,
                    progress/celebrate + completion, notifications/settings, starter/selection, setup/flow,
                    pro/plan, pwa/install + badge)
  src/lib/          kv (localStorage), haptics (web vibration)
  public/           index.html (page template with the PWA and link-preview tags), sw.js (service worker),
                    landing/ (the landing page's video, poster, and screenshots; from render.mjs --publish),
                    manifest.webmanifest + icons/ (generated by `icons`), offline.html,
                    _redirects (SPA fallback) and _headers (static host)
  e2e/              Playwright web smoke test (uses installed Edge)
packages/tokens     Trevana design tokens and per-app themes
apps/api            Fastify API + background jobs
  prisma/           schema.prisma, migrations/, seed.ts
  src/modules/      auth (+ links.ts: one-tap links, sign-in by email, email confirmation),
                    texts (phone number, codes, STOP/START webhook),
                    demo (the public read-only demo family),
                    dev (the email and text outboxes, development only), families (members, kid profile
                    switching), invites,
                    chores (+ starter list), instances (planning, agenda, actions, submissions),
                    reviews, plans (Basic vs Pro, trial), billing (Stripe: prices, Checkout,
                    portal, webhook, refresh, gifts),
                    uploads (photo upload forms, attach checks),
                    rewards (ledger, payouts, catalog, redemptions, job board listing),
                    progress (XP, levels, streaks, badges, family goal), feedback, usage (owner's numbers),
                    notifications (notify, inbox, settings, push subscriptions, unsubscribe;
                    hooks.ts maps events)
  src/lib/storage/  PhotoStorage interface + S3 adapter (s3.test.ts runs against local storage)
  src/lib/email/    EmailSender interface + Resend adapter + in-memory outbox
  src/lib/push/     PushSender interface + Web Push adapter (webpush.ts)
  src/lib/sms/      SmsSender interface + Twilio adapter (and webhook signatures) + outbox
  src/lib/ntfy/     NtfySender (ntfy.sh or self-hosted ntfy) + outbox
  src/lib/senders.ts the real email and push senders for a config (app, server, worker, run-once)
  src/lib/unsubscribe.ts  signed unsubscribe tokens and List-Unsubscribe headers
  src/lib/billing/  Billing interface + Stripe adapter (Family); focus.ts: Focus's (FocusBilling)
  src/lib/ai/       Ai interface + Anthropic adapter + scripted fake (Focus's coach)
  src/jobs/         pg-boss scheduling; planning.ts, lateness.ts, photoCleanup.ts hold the job logic
  src/worker.ts     optional standalone job worker (no HTTP)
  src/test/         test harness (useTestApp) and DB setup
packages/domain     recurrence (+ describeRecurrence), chore state machine, scheduler and
                    day load (summarizeDayLoad), points, defaults, starter chores, plans
packages/contracts  shared Zod request/response schemas
assets/brand/       app icons per Trevana app (SVG masters; see each folder's README)
docs/               plan, deploy runbook, self-hosting guide, Trevana suite notes
deploy/selfhost/    self-hosting: docker-compose.yml, web.Dockerfile (Caddy), Caddyfile, .env.example
```

## Commands (run from the repo root)

- `pnpm install`: install everything
- `pnpm lint` / `pnpm typecheck` / `pnpm test` / `pnpm build`: run across all packages via Turborepo
- `pnpm format` (writes) / `pnpm format:check` (CI)
- `pnpm db:up` / `pnpm db:down`: start/stop Postgres + photo storage (RustFS; needs Docker Desktop running)
- `pnpm --filter @trevana/api dev`: API on http://localhost:3000 (copy `apps/api/.env.example` to `.env` first)
- `pnpm --filter @trevana/api db:migrate --name <change>`: create + apply a migration after editing `schema.prisma`. It needs an interactive terminal when a change could lose data (e.g. dropping a column). From a script: write the SQL with `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` into a new `prisma/migrations/<timestamp>_<name>/migration.sql`, then `pnpm --filter @trevana/api db:deploy`.
- `pnpm --filter @trevana/api db:seed`: demo family (mom@example.com / dad@example.com, password `chores-demo-password`; Billy PIN 1111, Sally PIN 2222), using points, with a small rewards catalog and a "Wash the car" job on the job board
- `pnpm --filter @trevana/api job:plan` / `job:mark-late` (also expires missed chores and unclaimed job-board jobs) / `job:cleanup-photos` / `job:send-instant` / `job:send-digests`: run a background job once, now (in development its emails go to that process's own outbox, so use the API's `/v1/dev/outbox` only for emails the API itself sent)
- `pnpm --filter @trevana/api stats`: usage over 24 hours, 7 days, and 30 days (accounts, active people, each app); `job:send-usage-report` sends the owner's emails now
- `pnpm --filter @trevana/api push:keys`: print a new Web Push (VAPID) key pair
- `pnpm --filter @trevana/api demo:reset`: rebuild the public demo family now
- `pnpm --filter @trevana/api gift:code --days 365 [--uses 5] [--expires 2027-06-30] [--note "Beta testers"]`: make a gift code for free Pro
- `pnpm --filter @trevana/api grant:pro <familyId> <YYYY-MM-DD>`: give a family Pro until a date (a gift; never edit `Subscription` rows by hand)
- `pnpm --filter @trevana/api storage:setup`: apply the photo bucket's CORS and lifecycle rules (production setup; see docs/deploy.md)
- `docker build -f apps/api/Dockerfile -t trevana-api .`: the production API image (migrations: `npm run db:deploy` inside it)
- `pnpm --filter @trevana/api worker`: run jobs in a separate process (then set `RUN_JOBS=false` on the API)
- `pnpm --filter @trevana/web dev`: the web app's dev server, in a browser
- `pnpm --filter @trevana/web export:web` then `pnpm --filter @trevana/web serve`: the static web build on :8081, served like production (SPA fallback for deep links such as `/go/<token>`, plus `_headers`)
- `pnpm --filter @trevana/team-web dev` (port 8082), `export:web`, `serve` (:8082), `e2e` (needs the API on :3000 in development and the served Team app): the Trevana Team web app
- `pnpm --filter @trevana/focus-web dev` (port 8083), `export:web`, `serve` (:8083), `e2e` (needs the API on :3000 and the served Focus app): the Trevana Focus web app
- `pnpm --filter @trevana/api job:send-focus-digests`: send Focus's daily emails that are due, now
- `pnpm --filter @trevana/api focus:gift-code --tier GOLD --days 90 [--uses N] [--expires YYYY-MM-DD] [--note ...]` / `focus:grant <userId> <tier> <YYYY-MM-DD>`: free Focus plans (never edit `FocusSubscription` by hand); `stripe:focus-portal`: create Focus's Stripe portal configuration (see docs/deploy.md, "Selling Trevana Focus")
- `pnpm --filter @trevana/api eval:coach [scenario-id ...]`: run Focus's coach eval set against the real model (needs `ANTHROPIC_API_KEY`; costs money, prints the total)
- `pnpm --filter @trevana/web e2e`: Playwright smoke tests (family setup + kid; parent tools) (needs the built API on :3000 and the web app on :8081; rebuild the API first, a stale `dist` fails in confusing ways)
- `pnpm --filter @trevana/web icons` / `team-web icons` / `focus-web icons`: re-export that app's icon PNGs and web app manifest after editing `assets/brand/<app>` or the palette
- Single package: `pnpm --filter @trevana/domain test`

API tests need Postgres running. They use a separate `chores_test` database that the test setup creates and migrates automatically, and they wipe it between tests. Use the `useTestApp()` harness; it provides a controllable clock (`t.advance(ms)`). Remember that advancing past 15 minutes expires access tokens, so call `t.refresh(session)` afterwards.

CI (`.github/workflows/ci.yml`) runs format:check, lint, typecheck, test, the web build, and the Docker image on every push/PR, with a Postgres service container. Deploys (`deploy.yml`) follow a green CI on `main` and skip themselves until their secrets exist.

## Conventions

- ESM everywhere (`"type": "module"`); relative imports use the `.js` extension (NodeNext resolution).
- Strict TS (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`). Use `import type` for type-only imports.
- Tests: Vitest, `*.test.ts` next to the source.
- Generated Prisma client lives in `apps/api/src/generated/` (gitignored); the api's `dev`/`build`/`typecheck`/`test` scripts regenerate it.
- pnpm enforces a minimum release age on dependencies, in strict mode: an install fails if a version is too new. Pin an older version; don't add `minimumReleaseAgeExclude` entries. Packages allowed to run install scripts are listed under `allowBuilds` in `pnpm-workspace.yaml`.
- Windows/PowerShell 5.1: don't round-trip source files through `Get-Content`/`Set-Content` (they mangle UTF-8). Use the editor tools.
