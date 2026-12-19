# Trevana Team: design

Status: in progress (stages 1–3 built, plus the Sprints layer without the retro, and the workload view with time off). Designed December 2026. Trevana Team is the second app in the suite (see [trevana-suite.md](trevana-suite.md)).

Store title: "Trevana Team: Tasks & Sprints". Tagline: "Precision Execution for Modern Teams."

## The decision: one app, with Agile as a layer a team turns on

Trevana Team doesn't have an "Agile mode" and a "non-Agile mode". Every team starts with the same simple base: work on a board, recurring work, review, and a daily digest. A team that wants Scrum turns on **Sprints**, and turning it off hides that layer without losing anything.

Why not two modes:

- **Teams can't choose well on day one.** Most don't know whether they're "Agile", and asking makes onboarding a quiz.
- **Switching later shouldn't be a migration.** Two modes usually means two data models. Jira's separate Scrum and Kanban project types are the cautionary example.
- **A one-person team can't maintain two products.** Two modes means two sets of screens, rules, and tests.

This is how Trevana Family already treats Pro: a setting can be turned on and off, and nothing is ever deleted.

## Who it's for

**Compete where Trevana is already strong, not where Jira and Linear are.** Trevana's engine is unusually good at four things competitors handle badly:

- **Recurring work:** weekly reports, monthly closes, quarterly reviews, daily opening checklists.
- **Assignment by capacity:** spreading work by who has time this week, not round-robin.
- **Review:** "done" means a reviewer approved it, with a photo or checklist when needed.
- **Gentle accountability:** a daily digest, not a firehose of alerts.

So the first customers are **small teams (3–30 people) with routine work plus projects**:

| Team                       | Recurring work                                  | Projects                      |
| -------------------------- | ----------------------------------------------- | ----------------------------- |
| Operations / office admin  | Payroll prep, supply orders, vendor check-ins   | Office move, new tool rollout |
| Agencies                   | Client reports, social posts, monthly invoicing | Campaigns, site launches      |
| Clinics, salons, gyms      | Opening/closing checklists, equipment checks    | Renovations, new services     |
| Property management        | Inspections, maintenance rounds                 | Turnovers, capital projects   |
| Marketing teams            | Weekly content, newsletter, analytics review    | Launches                      |
| Software teams (secondary) | On-call handoffs, dependency updates            | Sprints, releases             |

Positioning line: **"The work your team does every week, done on time, with projects alongside."** Software teams can still use Sprints, but they aren't the first market.

## Core concepts

| Family (today)                   | Team                                                                                           |
| -------------------------------- | ---------------------------------------------------------------------------------------------- |
| Family                           | **Workspace** (the company or org), containing **Teams**                                       |
| Parent / kid                     | **Admin / Manager / Member**, plus **Guest** (a client or contractor; sees only what's shared) |
| Chore (recurring template)       | **Routine**: recurring work, planned automatically                                             |
| Chore instance                   | **Task**: one piece of work with a due date, assignee(s), status, and an optional reviewer     |
| Review queue                     | **Review**: approve, send back with a note, or decline                                         |
| Daily capacity (minutes per day) | **Capacity** (hours per week, minus time off)                                                  |
| Job board                        | **Up for grabs**: unassigned tasks anyone on the team can take                                 |
| Family goal                      | **Team goal**, a shared target ("Ship the Q1 launch", "Zero overdue inspections this month")   |
| XP, levels, badges               | **Quiet recognition:** kudos, streaks of on-time weeks, and personal stats visible only to you |
| Rewards ledger                   | Nothing at launch. Workplaces pay people; points would feel odd.                               |

New in Team:

- **Projects:** a group of tasks with an owner, a target date, and a status (on track, at risk, off track).
- **Workflow:** a team's columns. The default is To do → In progress → In review → Done; teams can rename them or add columns.
- **Dependencies:** "blocked by" links between tasks.
- **Comments and @mentions** on tasks and projects.
- **Estimates:** effort in hours (from Family's effort minutes). Sprints use the same hours (decided December 2026: no points).

## The base (every team)

- **Board and list views** of tasks, filtered by team, project, person, or label. A "My work" view per person, with **Today** as the home screen (Family's Today, grown up).
- **Routines:** recurring tasks with the same recurrence rules as chores (daily through yearly, specific weekdays, "first Monday of the quarter"). Each routine can have:
  - a checklist;
  - a reviewer;
  - reference files.
- **Assignment by capacity** (Family's scheduler):
  - A routine can go to one person, rotate, or be balanced across a pool by who has room this week.
  - Time off (vacation, part-time days) lowers capacity, and the scheduler plans around it automatically.
  - This is the headline feature competitors lack.
- **Review:**
  - A task can require approval before it's done.
  - The reviewer can approve it or send it back with a note.
  - Proof can be a file, a photo, or a link.
  - Approvals can be done in bulk.
- **Late is a flag, not a status** (as in Family): a late task can still be finished, and the history keeps it honest.
- **The daily digest:** one email (and optional Slack or Teams message) per person each morning: what's due, what's waiting for your review, and what's blocked. Instant alerts only for mentions and direct assignments.
- **Workload view:** each person's planned hours against capacity for the next few weeks, with overload in amber (`colors.attention`; Family's week view, scaled up).
- **Starter templates:**
  - Ready-made routines per kind of team, such as "Agency: monthly client report" or "Clinic: daily opening checklist".
  - These come from Family's starter chore list.

## The Sprints layer (turned on per team)

- **Sprints:** fixed-length cycles (1–4 weeks) with a start date, a goal, and a planned scope.
- **The backlog:**
  - Unscheduled tasks, ranked.
  - Planning adds tasks to the sprint with buttons (Add to sprint, Move up, Move down, To top), so it works without dragging.
  - The capacity bar shows whether the sprint fits the team's hours, reusing the workload math.
- **Estimates:** hours, the task's own estimate (so the capacity bar and the workload view agree).
- **Burndown and velocity,** for the **team**, never per person.
- **Carry-over without blame:** when a manager finishes a sprint (there's no automatic end; the page says when the end date has passed), unfinished tasks move into the next planned sprint, or a new one of the same length, with a small "carried over" note and no "failed" label. This follows the brand rule of never punishing.
- **The retro:** a short board (went well, didn't, try next), with action items that become tasks.
- **Routines and sprints coexist:** routine tasks show in the sprint but count apart from planned work, so the team sees how much of its time goes to upkeep.
- **Turning Sprints off** hides sprints and burndown. Tasks keep their history, and turning it on again restores everything.

## Recognition, not surveillance

The Branding Suite's rules apply, adapted for work:

- **No leaderboards and no per-person productivity rankings.** Managers see workload and overdue items, not scores.
- **Personal stats are private:** on-time streaks and tasks finished show only to the person themselves.
- **Kudos:** anyone can thank anyone on a finished task, shown on the task and in the weekly digest.
- **Team goals** celebrate together when reached.
- **No gamified pressure:** no XP or levels at launch. These could come later as an opt-in, per person.

## Integrations

**At launch:**

- **Slack and Microsoft Teams:** the digest, mention alerts, and "approve" buttons in the message.
- **Calendar (ICS feed):** each person's due dates.
- **Email-to-task:** forward an email to the team's address to create a task.

**Later:**

- **Single sign-on:** Google and Microsoft sign-in.
- **An API and webhooks.**
- **Integrations:** Zapier, GitHub, and Jira import.

## Plans and pricing (decided December 2026)

**Competitor list prices, per person per month, billed yearly** (from third-party pricing roundups checked in late 2026; the vendors' own pages are the authority):

| Product    | Plan                   | Price                         | Notes                                 |
| ---------- | ---------------------- | ----------------------------- | ------------------------------------- |
| Trello     | Standard / Premium     | $5 / $10                      |                                       |
| ClickUp    | Unlimited / Business   | $7 / $12 (new plans $9 / $17) | restructuring its plans in late 2026  |
| monday.com | Basic / Standard / Pro | $9 / $12 / $19                | 3-seat minimum, seats sold in buckets |
| Jira       | Standard               | about $9.70                   | free up to 10 users                   |
| Notion     | Plus / Business        | $10 / $20                     |                                       |
| Linear     | Basic / Business       | $10 / $16                     |                                       |
| Asana      | Starter / Advanced     | $10.99 / $24.99               | 2-seat minimum                        |
| Basecamp   | Pro                    | $79 a month, flat             | not per seat                          |

**Decision:**

- **Free:** up to 5 people (pending invitations count) and 1 team, with the whole base (tasks, routines, review, the digest, time tracking) and 30 days of history.
- **Pro: $6 per person per month billed yearly, $8 billed monthly.** No seat minimum. Any number of people and teams, Sprints, workload and time off, full history.
- **The trial:** every workspace starts with 30 days of Pro, no card needed (like Family).
- **Business (later):** single sign-on, audit log, admin controls, priority support.

Why $6: below Asana, monday, Notion, and Linear, and level with ClickUp's yearly price. Small office teams compare on price, and the free tier covers a 5-person office outright. Recurring routines, capacity planning, and review, which competitors charge more for or don't have, are already in.

Billing is per seat through Stripe, one Stripe customer per workspace, reusing Family's billing module.

## Architecture (as built)

**One login from day one, products kept apart.** One Trevana account (email and password) works in both apps; someone can use Family only, Team only, or both. Everything else is separate.

- **One API and one database,** with Team in its own module and tables:
  - Routes live under `/v1/team` (`apps/api/src/modules/team`).
  - Team's tables point at the shared `User` and never at Family tables.
  - Why not a second API: the sign-in cookie lives on `api.trevana.app`. With one API, both apps share it, and signing in to one signs you in to the other in that browser, with no separate identity service to run.
- **Shared sign-in, safely:**
  - The Team app adopts the cookie when it has no session of its own.
  - Refreshes that race between two apps or tabs get a 30-second grace period instead of being treated as token theft.
- **Separate rules and contracts:**
  - `@trevana/team-domain` (roles, the task state machine, plans, time tracking, emails) and `@trevana/team-contracts`.
  - Team reuses Family's pure helpers from `@trevana/domain` (calendar, time zones, recurrence, scheduling).
- **Separate web app:** `apps/team-web` at `team.trevana.app`, with the Team theme.
- **Shared UI:** `@trevana/ui` holds the components, the API client, and the session manager, moved out of Family. Each app gives the components its theme at build time (`@trevana/app-theme`).
- **Kept apart in code:** Team never imports Family modules, and Family never imports Team modules. Both may use `lib/*` and the account modules.

The state machine is Team's own: OPEN, IN_PROGRESS, IN_REVIEW, DONE, and CANCELED. A task with a reviewer goes to review when done, unless the reviewer did it. Sending work back needs a note, which also becomes a comment. Every status change goes through `transitionTask()`, with version checks and an audit event.

## Screens (web app and PWA, like Family)

1. **Today:**
   - My tasks due today and overdue.
   - Waiting for my review.
   - Blocked.
2. **Board:** per team, or per project.
3. **Backlog and sprint** (when Sprints are on).
4. **Routines:** the recurring work and who it's planned for, with the week view.
5. **Workload:** people against capacity, and time off.
6. **Projects:** the list and detail views, with status updates.
7. **Review:** the queue, with bulk approve.
8. **Team settings:** workflow columns, Sprints on/off, members and roles, integrations.
9. **Me:** notifications, digest time, personal stats, password.

## Rollout

1. ✅ **Shared foundations:** `@trevana/ui` moved out of Family (Family unchanged, all its tests passing); `team-domain` and `team-contracts`.
2. ✅ **Team core (API):**
   - Workspaces: a General team and a 30-day trial.
   - Members and roles: a workspace keeps an admin.
   - Teams, and emailed invitations.
   - Tasks: numbers, assignees, a reviewer, a checklist, and comments.
   - Actions, Today, and time tracking with an off switch.
3. ✅ **The Team web app:**
   - Sign in and up, invitations (`/join/<token>`), and the welcome screen.
   - Today, Board, People, and Settings.
   - Task detail and editing.
   - A Playwright test covers sign-up through approval and the shared sign-in.
4. **Routines, capacity, and the digest:**
   - ✅ Time off (dates only, shown as Away) and the workload view (a Workload tab; Pro).
   - Recurring routines planned by capacity and time off.
   - The review queue with bulk approve.
   - The daily digest email and Web Push.
   - Starter routines for office operations.
5. **Projects and dependencies** (time tracking is already in).
6. **The Sprints layer:**
   - ✅ A ranked backlog, sprints (planned, active, finished; one active per team), the capacity bar, carry-over with a note, burndown, and velocity, per team and Pro (December 2026).
   - The retro board.
   - Routines counting apart from planned work (after routines).
7. **Plans and billing:** Stripe per-seat Checkout and portal, seat sync, gift codes.
8. **Launch:**
   - The Cloudflare Pages project and DNS for `team.trevana.app`.
   - Deploys for both web apps, a demo workspace, and docs.
   - Then a beta with a few office teams.

## Decisions from the owner (December 2026)

1. **First market:** office operations.
2. **Login:** one login from day one, with the products kept as separate as possible.
3. **Time tracking:** in, with an admin switch to turn it off (entries are kept).
4. **Guests (clients on shared projects):** later.
5. **Pricing:** Free up to 5 people; Pro $6 yearly or $8 monthly per person (above).
6. **Sprints:** the core first, the retro later; estimates in hours only; time off included, lowering capacity in both the workload view and sprints.

## Account emails from Team

"Forgot your password?" in Team sends `app: "team"`: the reset email names Trevana Team, and its link opens `team.trevana.app/go/<token>`, which signs the person in and opens Team's Change password page. The "your password was changed" notice names the app the change was made from. The password itself is shared, so the new one works in both apps. Team's icon (the "T" as a task board, in slate, indigo, and cyan) is in `assets/brand/trevana-team`.

## To do (later)

- **The sprint retro:** went well, didn't, try next; action items become tasks.

- **Guests:** clients or contractors who see only the projects shared with them.
- **Slack and Microsoft Teams:** the digest, mentions, and approve buttons in the message.
- **Sign-in:** single sign-on (Google, Microsoft), and the Business tier.
