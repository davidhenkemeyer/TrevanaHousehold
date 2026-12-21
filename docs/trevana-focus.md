# Trevana Focus: design

**Trevana Focus** ("Uninterrupted Flow, Continuous Growth.") is the suite's app for one person's own goals: losing weight, working out, spending less, reading more, keeping a daily habit. Each goal gets its own plan, its own progress, and an AI coach that keeps adjusting the plan as life happens. It's the first Trevana app with AI on the backend.

This doc is the agreed design. Where there was a real choice, it notes the options considered; the owner's decisions are listed at the end. Stage 1 (goals, progress, streaks, and the daily email, without AI) and stage 2 (the AI coach's goal setup) are built; see "Progress" below.

## What the health coach taught us

The owner's private health-coach app (a separate project) is the model. It has:

- a program built around the person's real week: hockey nights, a gym at lunch, a Peloton at home, the breakfasts they already eat;
- daily targets that change with the kind of day;
- "anchors", events whose time changes (puck drop) with the plan's items following them;
- a morning email with the day's plan, and text reminders at chosen moments;
- check-offs and a weight chart.

Three lessons:

1. **A plan works when it's built from what the person already has and does.** That's equipment, habits and food they already have. Focus asks for these and plans around them.
2. **The plan has to change when life does.** The health coach's program was written once, by hand, with AI help. The app makes no AI calls, so "I can't eat dairy" means editing JSON. In Focus, you tell the coach and the plan changes.
3. **A good plan is easy to ignore.** Nothing happens when you skip a day. Focus needs reasons to come back (see [Staying motivated](#staying-motivated)).

## Core concepts

- **Goal:** one outcome with a way to measure it and, usually, an end date. For example, "Lose 15 pounds by April 12". Each goal is separate: its own plan, its own progress, its own coach conversation and history.
- **Plan:** the goal's recurring actions, such as "30-minute Peloton ride, Tue/Thu/Sat 6:30am" or "Pack lunch, weekdays". It's built from the person's **profile** (equipment, habits, schedule, limits) and expanded into dated items by the same kind of recurrence engine Trevana Family uses. A plan can also hold **one-time steps** ("Book the exam", "Buy running shoes"), optionally by a due date. These stay on Today from their start until they're checked off; past the due date they read "was due", with no penalty. They're never the key step, never count toward the goal, and never affect streaks.
- **Today:** every goal's items for the day, merged into one timeline and tagged by goal.
- **Log:** what happened. Check-offs ("did the workout"), measurements ("weight 182.4", "spent $34 at Chipotle"), and notes ("knee sore").
- **Progress:** computed per goal from the log (below), shown as a bar with a **pace line**: ahead, on track, or behind where you'd need to be by now.
- **Feedback:** anything you tell the coach ("no dairy", "I travel Mondays", "make it easier this week"). It becomes a lasting **constraint** or a one-time adjustment, and the plan is revised.
- **Profile:** facts about you that every goal can use: equipment (Peloton bike, dumbbells, a gym at work), habits already in place (hockey Mon/Thu, an omelette most mornings, protein bars on hand), schedule, and limits (no dairy, bad knee). You enter them once, and every goal's coach sees them.

## Goal types and progress

Most goals fall into a few shapes. The shape decides how progress is measured, so it's set when the goal is created: the AI suggests it, and you can change it.

| Shape                          | Example                                     | How progress is measured                                                                                    | Comes from                     |
| ------------------------------ | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------ |
| **Reach a number**             | Lose 15 lb in 4 months; save $1,500 by June | (start − latest) ÷ (start − target), with a trend line through noisy readings (weight uses a 7-day average) | Measurements you log           |
| **Do it N times per period**   | Work out 3 times a week for 8 weeks         | Sessions done ÷ sessions due so far; each week is met or missed                                             | Check-offs                     |
| **Stay under a limit**         | Under $100 a week on dining out             | Weeks under the limit ÷ weeks so far, plus this week's meter ($62 of $100)                                  | Spending you log               |
| **Every day**                  | Meditate 10 minutes every day               | Days done ÷ days so far, plus the streak                                                                    | Check-offs                     |
| **Count up**                   | Read 12 books this year                     | Count ÷ target, against the pace                                                                            | Check-offs ("finished a book") |
| **Milestone**                  | Run a 5K under 30 minutes by May            | Steps toward it (run 2K, 3K, 5K, then race pace), plus your best time                                       | Check-offs and measurements    |
| **Self-rated** (anything else) | Be more patient with my kids                | A weekly 1–10 rating you give, with the coach asking what changed                                           | Your rating                    |

**The progress indicator (decided):** computed from what you log wherever the goal can be measured, self-rated only where it can't, and a pace line ("on track", "2 workouts behind") on every goal. Strides and Beeminder show that "am I on pace?" motivates more than a percentage. For computed goals, the coach can add a note ("weight is noisy; your trend is down 2.1 lb") but never overrides the number. (Rejected: computed only, which can't handle goals that resist measuring; a self-reported slider everywhere, which drifts toward wishful thinking.)

**Where the data comes from (the app is web-only, so it can't read Apple Health directly):**

| Option                                                                    | At launch?                                                                                                                                    |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Typing it in the app (one tap from the daily email)                       | Yes                                                                                                                                           |
| **Replying to a text:** "182.4", "done", "spent 23 dinner"                | Yes (Pro). The texts webhook already exists                                                                                                   |
| **Pasting a result:** a Strava or Peloton share link; the server reads it | Later, with connected accounts                                                                                                                |
| Connected accounts: Strava, Fitbit, Withings scales, Oura (OAuth)         | Later, one at a time, starting with whatever early users ask for most                                                                         |
| Bank connection for spending goals (Plaid)                                | Later, if ever. It's costly, regulated, and a big trust ask. A weekly "how much did you spend on dining out?" prompt covers most of the value |

## Example goals to start from (6, decided)

Each is a template with its shape, sensible defaults, and the coach's first questions. The person edits the wording and numbers before starting.

1. **Lose 15 pounds in the next 4 months.** Reach a number, weight, about 0.9 lb a week. The coach asks about equipment, sports, what you usually eat, and any medical limits.
2. **Work out 3 times a week for the next 8 weeks.** N times per period. It asks what you have (gym, Peloton, nothing) and which days work.
3. **Spend under $100 a week on dining out.** Stay under a limit. It asks when you usually eat out and suggests swaps such as packed lunches and a planned treat night.
4. **Read 12 books this year.** Count up, with a pace of one a month. It suggests a daily reading slot built around your routine.
5. **Run a 5K in under 30 minutes by spring.** Milestone, with a progression plan based on your current fitness.
6. **Save $1,500 for a vacation by summer.** Reach a number, money. It works out a weekly amount and suggests where to find it.

Every template stays inside safe limits. Weight goals are capped at 1–2 lb a week, and the coach counter-proposes anything faster.

## One goal at a time (decided: combined goals aren't allowed)

A goal with one measure gets a clear plan and an honest progress bar. "Lose weight, save money, and read more" gets neither. The plans also count goal slots (below), which tempts people to combine goals. **Focus allows only single goals.**

- **The data model enforces it.** A goal has exactly one shape and one measure (one number, one count, one limit). There's no field for a list of parts, so a combined goal can't be saved however it's worded.
- **The AI catches it in the wording.** When a goal is created or edited, the coach checks whether it's really several goals. If it is, it explains why and offers a one-tap split, within the plan's goal limit:

  > "This looks like three goals: losing 15 pounds, saving $1,500, and reading 12 books. Each needs its own plan and progress, so Focus keeps them separate. Split it into 3? (Your plan allows 3 goals.)"

  The buttons are **Split into 3** and **Edit the goal**. If the plan has fewer free slots, the coach asks which one to start with.

- **Room for a wrong call.** One goal can involve several actions ("lose 15 pounds by eating better and working out" is one goal, measured by weight). The coach is told this, and if it still flags a goal, **"This is one goal"** lets the person explain, and the coach checks again with that explanation.

## The AI coach: what it does

All AI calls go through the API server, never from the browser. The building blocks:

1. **Setting up a goal (a chat).** The coach asks one or two questions at a time: what you have, what you already do, your schedule, your limits. When it has enough, a structured step turns the answers into the goal (its shape, numbers and dates) and the first plan. Profile facts it learns ("has a Peloton") are saved to the profile for other goals too.
2. **Recommendations:** a short "how to get there" for each goal. The approach, why it fits you, and the 2–3 actions that matter most. It's shown on the goal's page and refreshed by the weekly review.
3. **Feedback becomes plan changes.** You tell the coach what's changed, either in the app or by replying to a text. For example: "I can't eat dairy", "I'm traveling next week", "make Tuesdays lighter". The coach decides:
   - **Lasting constraint** (no dairy): saved to the profile, applied to **every** goal whose plan it affects.
   - **Temporary** (traveling next week): applied to those dates only.
   - **Change to the goal itself** ("make it 10 pounds", "push the date to June"): goes through goal editing, below.

   **How changes apply (decided), depending on who started the change:**
   - **You asked for it** ("I can't eat dairy", "swap today's run"): it applies at once, the coach shows what changed ("3 snacks changed: Greek yogurt → almond butter and apple, …"), and **Undo** sits next to it. Asking and then confirming again would be one step too many.
   - **The coach suggests it on its own** (the weekly review, shrinking the plan after missed days, a new idea): it waits for **Accept** / **Not now**. Nothing you didn't ask for shows up in tomorrow's email.
   - A setting to make everything wait for Accept can come later, if people ask for it.

4. **Swap one item:** "Choose something else, my shoulders are sore." One replacement, and "avoid shoulders" is saved as a short-lived constraint (3 days). Pain beyond soreness ("sharp pain", "chest pain", "dizzy") gets "please see a professional", never a workaround.
5. **Weekly review (Sunday):** what went well, where you're behind pace and why, one change for next week, and the plan updated to match.
6. **Noticing slips:** two missed days and the coach **shrinks** the plan to the essentials. It grows it back as you return. It never piles on catch-up work.

**Adjusting a goal:** you can change a goal's target, date, or wording at any time.

- The coach checks the change makes sense. "Lose 15 lb by next month" gets a gentle counter-proposal.
- The old version is kept, so the history shows "Target changed from 15 to 10 lb on Feb 3".
- Progress is recalculated against the new target from the original start, so nobody erases a slow month by moving the goalposts.

**Plan updates, three options:**

- **A. Rebuild every goal's plan every night:** the most responsive, and the most expensive: about $1.50 a month per goal on Opus 5.5, half that with Batches.
- **B. Weekly plans, plus a change only when something happens** (feedback, a swap, a missed day, the weekly review). **Decided.** Plans are mostly routine anyway; the recurrence engine turns the weekly plan into each day's items without any AI. This cuts AI cost about 3–5× and keeps the plan stable, so you can learn it.
- **C. AI only when you ask:** cheapest, but the coach stops noticing things.

**Model and costs:**

- The model is Claude Opus 5.5 (`claude-opus-5-5`), with effort set per call and server-side refusal fallbacks.
- Weekly plans go through the Batches API, at half price.
- Prompt caching puts the coach's instructions and the person's profile first.
- Every call's tokens and cost are logged per person, so prices rest on real numbers before launch.

Estimated AI cost per active goal under option B: about **$1–1.50 a month**, plus about $0.50 once to set up each goal. A person with 3 goals costs about $3–4.50 a month, or $5–7.50 with 5. These are estimates, to check against an eval. A cheaper model for simple steps (swaps, reading pasted results) is the owner's call after measuring.

**Safety:**

- Focus is a planning coach, not a medical provider. It says so at setup and in every prompt.
- Health goals ask about injuries, conditions, pregnancy, and history of disordered eating. Any of these makes plans conservative, and disordered eating steers away from weight targets entirely.
- Money goals give general budgeting suggestions, never investment advice.
- Adults (18+) only at launch.

## Staying motivated

Carried over from the first proposal:

- **A streak with a "minimum day":**
  - The day counts when you do your most important item for each goal.
  - Streak freezes are earned, never sold.
  - The streak shows in the email's subject line.
  - One "streak at risk" reminder goes out in the evening.

  Options: **one overall check-in streak**, **one streak per goal**, or **both**. **Decided: both.** the overall streak keeps you opening the app, and per-goal streaks matter for "every day" goals.

- **A shareable daily result, like Wordle's:** `Trevana Focus · Day 47 🔥 🟩🟩🟨 2/3 goals`. You paste it yourself; nothing is posted for you, and no health details are included.
- **A training partner:**
  - A shared streak with one friend, counting the days you both show up.
  - A once-a-day nudge.
  - You see each other's check-ins, never the details.
- **Later:** friends with kudos, and group challenges with a shared goal. No leaderboards, as across the suite.

## Competition (late 2026; third-party prices, approximate)

| App                                             | What it is                                                 | Price (US)                                    | What Focus learns from it                                                                                    |
| ----------------------------------------------- | ---------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| **Noom**                                        | Weight loss with coaching and psychology lessons           | about $70/month or $209/year                  | People pay a lot for weight loss with guidance. Focus covers weight and much more for far less               |
| **Fitbod**                                      | AI strength workouts from your equipment                   | $12.99–15.99/month, $80–96/year               | Plans built from the equipment you have, which is Focus's core idea, but only for workouts                   |
| **Strides**                                     | Goals and habits with pace lines                           | about $5/month, or $40–60/year                | The pace line ("behind by 2 workouts") is the right progress display. No AI                                  |
| **Beeminder**                                   | Goals with money at stake if you fall off your line        | Free core; premium plans; pledges from $5     | Commitment works for some. A "yellow brick road" shows the pace. Hard to learn                               |
| **stickK**                                      | Commitment contracts with a referee                        | Free; optional stakes                         | A friend as referee is like Focus's partner. Stakes are optional                                             |
| **Habitica**                                    | Habits as a role-playing game                              | Free; about $4.99/month                       | Games keep some people coming back; parties add peer pressure                                                |
| **Finch**                                       | A self-care pet that grows as you do things                | about $69.99/year                             | Gentle, kind motivation, strong with people who dislike pressure                                             |
| **Rocky.ai**                                    | AI life coach (reflection questions)                       | Free tier; about $9.99/month                  | AI coaching sells at about $10 a month, but it's talk, not a plan                                            |
| **Goals.ai, Goalwize, Habit AI, HabitForge, …** | New AI goal planners and habit coaches, mostly iPhone-only | about $20–60/year, some with AI credit limits | The space is crowded with thin, cheap apps. They chat; few build a plan around your life and keep it updated |
| **YNAB, Monarch Money**                         | Budgeting with savings goals                               | about $100–110/year                           | Money goals are worth paying for. Focus's spending goals stay simple (no bank connection)                    |

**Where Focus stands out:**

1. **Plans built from your life:** your equipment, your sports, your food, your schedule. Not generic advice, and not a chat that forgets.
2. **Every kind of goal in one place**, each handled separately, with honest progress and a pace line.
3. **Ongoing adjustment:** feedback ("no dairy") changes the plan across every goal it affects.
4. **Works on any device** with no app store. A daily email or text with one-tap check-in gets around the "I never open the app" problem.
5. **Kind accountability:** streaks with freezes, a partner, and no punishment.

**The risks:**

- Most AI goal apps are cheap ($20–60 a year), and some have generous free tiers.
- Noom and Fitbod own the weight and workout searches.
- Focus has to show its difference in the first 5 minutes: the first plan, built from the person's own equipment and habits, is the hook.

## Plans and pricing (decided: the owner's plan)

Three paid plans, divided by how many goals you can have at once. Goal count is a good way to divide them, because AI cost grows with goals. There's no free plan after the trial.

| Plan       | Goals | Monthly | Yearly | What's included                                                                            |
| ---------- | ----- | ------- | ------ | ------------------------------------------------------------------------------------------ |
| **Basic**  | 1     | $3.99   | $29.99 | The full AI coach, weekly reviews, streaks, a partner, the daily email                     |
| **Silver** | 3     | $6.99   | $54.99 | Basic, plus texts (reminders, reply to log)                                                |
| **Gold**   | 5     | $9.99   | $79.99 | Silver, plus connected accounts when they arrive (Strava, Fitbit, Withings), more partners |

Why these prices:

- **Basic** is under every AI coach on the market (Rocky about $10 a month, the cheap AI apps $20–60 a year). One goal costs about $1–1.50 a month in AI, which leaves a margin after Stripe's fee.
- **Silver** sits with Strides and Habit AI, with a real plan and texts.
- **Gold** matches Fitbod and Strava. A heavy user costs about $5–7.50 in AI and about $1 in texts, and a typical one much less.
- **Limits protect the margin on every plan:** 30 coach messages a day (fair use), and a monthly coaching allowance in dollars per plan (decided December 2026): Basic $2.50, Silver $5, Gold $8 (the trial is Gold). Past it, the coach rests until the 1st; goals, check-ins, and the email keep working. Without a plan, there's no coach.
- **Later:** a Trevana bundle (Family Pro with Focus Gold), since one account already works across the apps.

**Trial (decided): 30 days of Gold, no card.**

- **Why not 3 months for everyone:** many goals run 8–16 weeks, so a free 3 months lets people finish a goal and leave without paying. Each active trial user costs about $10–20 in AI. Most apps run 7–34 days (Monarch 7, YNAB 34). Trevana Family's trial is 30 days.
- **3 months stays available** as a gift code (the gift-code system already exists), for launch promotions, early users, and partner invites.
- **Gold during the trial** lets people try several goals. When it ends, they choose a plan, and if they choose one with fewer goals, they pick which goals stay active.
- **If the trial ends without a plan,** goals are paused, not deleted. History and plans are kept, the app is read-only with a "pick a plan" banner, the daily email stops, and one reminder email goes out. Partners see "paused", never why.

**Plan rules** (same as the suite):

- Going down a plan never deletes anything.
- Goals over the new limit are **paused**, with history and plans kept, and you choose which stay active.
- Turning things off is always allowed.

## Screens (web app at `focus.trevana.app`, phone-first)

- **Today:** every goal's items in one timeline, tagged by goal, with one-tap check-off. Your streak sits at the top, and there are quick-log buttons ("log weight", "log spending").
- **Goals:** one card per goal with its progress bar, pace line ("2 workouts behind"), and streak. **New goal** opens the 6 examples or "start from scratch".
- **Goal page:**
  - the progress chart against the pace line;
  - the coach's recommendations;
  - the plan (the weekly routine);
  - the log;
  - **Talk to your coach** (feedback and questions);
  - **Edit goal** (target, date, wording, and the history of changes).
- **Coach chat:** one conversation per goal. Changes you ask for show what changed, with **Undo**; changes the coach suggests on its own appear as cards with **Accept** / **Not now**.
- **Me:** your profile (equipment, habits, schedule, limits), notifications (email, texts, quiet hours), your partner, your plan and billing, and your account.

## Architecture (the same pattern as Trevana Team)

- **One account, one API:** `/v1/focus/...`, with the same sign-in, cookie, emails, texts, and Web Push. A Focus-only user simply has no family or workspace.
- **Separate code:**
  - `packages/focus-domain` (pure rules): goal shapes and progress math, pace lines, streaks and freezes, plan expansion (built on `@trevana/domain` recurrence), plan limits, and safety checks on AI output.
  - `packages/focus-contracts`: the API schemas, plus the Zod schemas the AI's structured output must match.
  - API modules: `apps/api/src/modules/focus`.
  - The web app: `apps/focus-web`.
  - Tables point only at `User`.
- **AI behind `Deps.ai`** (`lib/ai`: the Anthropic SDK in production, an in-memory fake in tests, so CI never calls the model). Every AI result is validated against its schema and the domain's safety rules before it's saved. If a result fails, the server asks once more with the specific problem, then keeps the previous plan.
- **Rules carried over:** the server decides plan limits and progress, and the app only shows them; AI output is a suggestion the API checks, never trusted as-is.
- **Health data:** kept to what the plans need, never shown to partners, deleted with the account, and kept out of logs and error reports.

## Build stages

1. ✅ **Goals without AI:**
   - goals, the 6 templates, plans you edit yourself, Today, check-offs and measurements;
   - progress and pace lines;
   - streaks;
   - the daily email with one-tap check-in.
2. ✅ **The AI coach:**
   - goal setup chat, profile, first plan, recommendations;
   - the combined-goal check and split;
   - an eval set and usage logging.
3. **Feedback and adjusting:**
   - feedback becomes constraints and plan changes (Undo for changes you asked for, Accept / Not now for the coach’s own);
   - swaps;
   - editing goals with history;
   - weekly reviews.
4. **Texts and partners:**
   - reply to log, streak at risk;
   - training partners and the shared streak.
5. **Plans and billing:** Basic, Silver and Gold, the trial, gift codes, Stripe, limits, and pausing goals.
6. **Launch:**
   - `focus.trevana.app`, the icon, a demo person;
   - the privacy policy update for health data;
   - the deploy workflow.

## Decisions (all made by the owner, December 2026)

1. **Pricing:** Basic (1 goal) $3.99/mo or $29.99/yr; Silver (3 goals, adds texts) $6.99/mo or $54.99/yr; Gold (5 goals, adds connected accounts) $9.99/mo or $79.99/yr. No free plan after the trial.
2. **Trial:** 30 days of Gold, no card; 3 months only through gift codes and promotions.
3. **Progress:** computed where the goal can be measured, self-rated where it can't, and a pace line on every goal.
4. **Combined goals:** not allowed. One goal, one measure; the coach offers a split.
5. **Plan changes:** changes you ask for apply at once, with Undo; changes the coach starts wait for Accept.
6. **Plan updates:** weekly, plus when something happens.
7. **Streaks:** both an overall streak and one per goal.
8. **Example goals:** the 6 above.
9. **Adults only (18+) at launch.**
10. **Use Focus in Claude (December 20, 2026):** people can connect Focus to their own Claude as a custom connector (an MCP server), so their Claude plan pays for the conversation. Claude only (redirects allowlisted), on every plan, read and write. Anthropic doesn't allow apps to sign in with someone's Claude subscription, so this is the permitted way round.
11. **One-time steps (December 21, 2026):** a plan can include steps done once, like booking an exam, with an optional due date. People add them on the goal screen, and the coach and Claude can add them too. They stay on Today until done and stay out of streaks. Goals that build toward one event, such as a certification, needed them.

## Progress

### Stage 1, as built (December 2026)

- **Rules** (`packages/focus-domain`):
  - Goal shapes: REACH, TIMES_PER_WEEK, UNDER_LIMIT, DAILY, COUNT_UP, MILESTONE, and SELF_RATED.
  - Validation with safety limits: weight loss is capped at 2 lb (0.9 kg) a week, with the earliest safe date offered instead.
  - Progress and pace lines, measured from the original start. The first week of a weekly goal is prorated to the days left in it.
  - Streaks, overall and per goal: a day counts when the key steps due that day are done. You earn 1 freeze for every 7 days in a row, holding at most 2.
  - Plan steps on `@trevana/domain` recurrence; the 6 templates; plans and the trial; the daily email.
- **API** (`/v1/focus`):
  - profile (18+, time zone, daily email);
  - templates and goals (create, edit with history, pause, finish, archive);
  - plan steps, and entries;
  - Today, and check-ins, which go back up to 7 days.
  - Nothing is stored that can be computed: progress, streaks, and freezes come from history.
- **The daily email:** every 15 minutes the job sends to anyone whose time has come. The email has a one-tap link into Focus and one-click unsubscribe.
- **The web app** (`apps/focus-web`, port 8083):
  - welcome (18+);
  - Today (check-offs, quick log);
  - Goals; New goal (the examples or from scratch);
  - a goal's page (progress chart, log, plan steps, edit and history, actions);
  - Me (daily email and time, time zone, plan, password);
  - the unsubscribe page.
  - The icon is a placeholder: the "T" as a target's bullseye.
  - A Playwright smoke test covers sign-up through checking off today's workout.

### Stage 2, as built (December 2026)

- **The goal-setup chat** (`/v1/focus/coach`; the web app's "Plan it with your coach" on New goal, or "Tailor it with your coach" on an example). The coach asks a question or two at a time, then proposes one goal with its plan and advice, or 2–4 single goals to pick from when the person asks for several things at once. "Start this goal" starts it through the same rules as the form.
- **Checks on every answer** (`focus-domain/src/coach.ts`, `checkProposals`):
  - the goal rules, including the safe weight-loss pace;
  - exactly one key step, and steps that count toward the goal only where that makes sense;
  - a start within 30 days;
  - no weight target after a history of disordered eating.
  - A failed answer gets one retry with the problems listed; a second failure shows a fallback question instead of the proposal.
- **What the coach knows:** facts it learns (equipment, schedule, food, limits, health) are kept for every goal and listed in Me, where each can be deleted.
- **Advice:** a goal started with the coach shows "Your coach's advice" (the approach, why it fits, and key actions).
- **Model and cost:** Claude Opus 5.5, adaptive thinking at medium effort, structured output, with the instructions and the person's context cached. Every call's tokens and cost go to `FocusAiUsage`, and the daily usage email shows the coach's calls and cost. Fair use: 30 messages a day, plus the plan's monthly allowance (`COACH_MONTHLY_ALLOWANCE_MICROS`, checked before each turn: `COACH_ALLOWANCE`, or `PLAN_REQUIRED` once the trial is over). Answers are capped at 8,000 tokens.
- **The eval set:** 12 scripted conversations with checks in code (`apps/api/src/modules/focus/coach/eval`), run with `pnpm --filter @trevana/api eval:coach`. It calls the real model, so it costs money and never runs in CI.
- **The privacy policy and terms** name Anthropic as the coach's provider and say what the coach keeps.

### Stage 5, as built (December 2026; built before stages 3 and 4)

- **Plans** (`focus-domain/src/plans.ts`): Basic, Silver and Gold, monthly or yearly, at the prices above. The best running plan wins: a subscription, a gift, or the trial (Gold), so buying Basic during the trial keeps Gold until the trial ends.
- **Stripe** (`lib/billing/focus.ts`, `modules/focus/billing`):
  - one Stripe customer per person (`FocusProfile.billingCustomerId`), with the same Stripe account and secret key as Family, but its own products, prices, webhook endpoint (`/v1/focus/billing/stripe`) and portal configuration;
  - Checkout to subscribe; switching plans (tier or monthly/yearly) happens in the app (`POST /billing/change`, prorated at once); the portal is for the card, invoices and cancelling, with plan switching off;
  - the webhook only says whom to look up: `syncFocusSubscription` asks Stripe and writes `FocusSubscription`. The tier comes from the price id; an unknown price means no plan and is reported to Sentry.
- **Pausing over the limit, computed:** the oldest active goals the plan covers stay live; newer ones are "paused by your plan" (`livePlanGoals`): off Today and the daily email, check-offs refused (`GOAL_PAUSED_BY_PLAN`). Logging entries still works, so nothing measured is lost. They stay `ACTIVE` in the database, so a bigger plan (or pausing another goal) brings them straight back.
- **Gift codes** (`FocusGiftCode`, `pnpm --filter @trevana/api focus:gift-code --tier GOLD --days 90`): a tier and N days, once per person, days stacking after the trial or a running gift. `focus:grant <userId> <tier> <YYYY-MM-DD>` gives one person a plan directly.
- **The web app:** the plan page (`/plan`: plans, Monthly/Yearly, Choose or Switch, Manage billing, a gift code), linked from Goals, Me, the coach's allowance messages, and paused goals.
- **Usage:** the daily usage email counts paying people per tier and people on gifts.
- **Terms and privacy:** Focus's prices, renewal, switching, and the pause.

### Use Focus in Claude, as built (December 2026)

- **The connector:** `https://api.trevana.app/mcp/focus`, pasted into Claude (Settings > Connectors > Add custom connector). Stateless Streamable HTTP (`modules/focus/mcp`, `@modelcontextprotocol/server`), serving both the 2025-era protocol Claude speaks today and 2026-07-28.
- **Tools** (each calls the same services as the app, as the person, so every rule and plan limit applies): `get_today`, `list_goals`, `get_goal`, `list_goal_templates`, `check_in`, `undo_check_in`, `log_entry`, `delete_entry`, `create_goal`, `change_goal_status`. Each has a title and a read-only or destructive hint.
- **Safety:** `create_goal` goes through `checkPlannedGoal` (`focus-domain/src/coach.ts`, the coach's own checks without the advice): one key step, sensible steps, a start within 30 days, and no weight target when the coach's facts rule it out. The facts themselves are never returned.
- **Sign-in** (`modules/oauth`, shared, knowing nothing about Focus beyond a "can connect" check passed in): OAuth 2.1 with dynamic client registration (public clients, S256 PKCE), redirects only to Claude's callbacks (`MCP_REDIRECT_URIS`) or loopback (Claude Code). The consent screen is the Focus app's `/authorize` (sign-in comes back to it). Codes last 5 minutes and work once; refresh tokens rotate (60 days); access tokens last an hour and have their own key, issuer and audience, so they never work on `/v1` (or app tokens on `/mcp`).
- **Me > Use Focus in Claude:** the address to copy, three steps, and each connection (when connected, when last used) with Disconnect, which cuts it off at once.
- **Privacy and terms:** what a connected Claude can see and do, that it goes to Anthropic under the person's own agreement, and what we keep (the connection and its last use).

### Left for later stages

- Feedback and weekly reviews, with refreshed advice (stage 3); texts and partners (stage 4).
- Focus plans' feature differences (texts on Silver, connected accounts on Gold) arrive with those features.
- Launch: `focus.trevana.app` (Pages project, DNS, production CORS and `FOCUS_APP_URL`), the final icon, and a demo person (stage 6).
- Emails' From name is still "Trevana Family" for all three apps.
