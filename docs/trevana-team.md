# Trevana Team: design

Status: design, not started. Written December 2026. Trevana Team is the second app in the suite (see [trevana-suite.md](trevana-suite.md)).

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
- **Estimates:** effort in hours (from Family's effort minutes), with optional points when Sprints are on.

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
- **Workload view:** each person's planned hours against capacity for the next few weeks, with overload in coral (Family's week view, scaled up).
- **Starter templates:**
  - Ready-made routines per kind of team, such as "Agency: monthly client report" or "Clinic: daily opening checklist".
  - These come from Family's starter chore list.

## The Sprints layer (turned on per team)

- **Sprints:** fixed-length cycles (1–4 weeks) with a start date, a goal, and a planned scope.
- **The backlog:**
  - Unscheduled tasks, ranked.
  - Sprint planning drags tasks into the sprint.
  - The capacity bar shows whether the sprint fits the team's hours, reusing the workload math.
- **Estimates:** points or hours, whichever the team picks.
- **Burndown and velocity,** for the **team**, never per person.
- **Carry-over without blame:** unfinished tasks move into the next sprint automatically, with a small "carried over" note and no "failed" label. This follows the brand rule of never punishing.
- **The retro:** a short board (went well, didn't, try next), with action items that become tasks.
- **Routines and sprints coexist:** routine tasks show in the sprint but count apart from planned work, so the team sees how much of its time goes to upkeep.
- **Turning Sprints off** hides sprints, points, and burndown. Tasks keep their history, and turning it on again restores everything.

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

## Plans and pricing (a placeholder to check against competitors before launch)

- **Free:** up to 5 people, one team, routines, review, the digest, and 30 days of history.
- **Pro (per person, per month):** unlimited people and teams, Sprints, workload and time off, guests, Slack and Teams, full history, starter templates.
- **Business (later):** single sign-on, audit log, admin controls, and priority support.
- **The trial:** 30 days of Pro, no card needed, like Family.
- **Pricing is per seat,** billed to the workspace through Stripe, with the same billing module as Family (one Stripe customer per workspace).

## Architecture: building on the Trevana Engine

The suite notes say to extract shared code when a second app needs it. Trevana Team is that trigger.

**What moves into shared packages:**

| Package                              | From Family                                                                                                                                                |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@trevana/core` (pure, no I/O)       | `calendar`, `timezone`, `recurrence`, `describe`, `schedule` (capacity), `assignment`, `lateness`, `instanceWindow`, `stateMachine` (generalized), `links` |
| `@trevana/server` (Fastify + Prisma) | auth (sessions, one-tap links, password), notifications (notify, digest jobs, email, Web Push, ntfy), uploads, billing (Stripe, gifts), errors, feedback   |
| `@trevana/tokens` (already shared)   | a Team theme: same structure, a different accent palette (calmer, more neutral)                                                                            |
| `@trevana/ui` (new)                  | the shared building blocks from `apps/web/src/components`                                                                                                  |

**What stays app-specific:**

- **Family:** chores, rewards, XP, badges, PINs and pairing, starter chores.
- **Team:** workspaces, projects, workflows, sprints, dependencies, comments.

**Deployment:**

- **One monorepo:** `apps/team-web` and `apps/team-api`.
- **Separate databases:** a second database in the same Neon project, and a second Fly app.
- **Shared, not merged:** the two apps share code, not data. One Trevana login across apps can come later, through the shared auth package.
- **Self-hosting** works the same way: a compose file per app.

**How the extraction goes:**

- **Behaviour doesn't change:** Family must behave identically before and after. Move one package at a time, keep Family's 700+ tests green at every step, and only then start Team features.
- **The state machine is the one real generalization:** Family's chore statuses map to Team's workflow. Columns are configurable labels over a small fixed set of states (open, in progress, in review, done, declined), so the review rules stay in one place.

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

1. **Engine extraction:** shared packages, with Family unchanged and all tests green.
2. **The Team base:**
   - Workspaces, teams, and roles.
   - Tasks, board and list views, routines with capacity assignment.
   - Review, the digest, and comments.
3. **Workload and time off; projects and dependencies; starter templates.**
4. **The Sprints layer:** backlog, sprints, estimates, burndown and velocity, retro.
5. **Slack and Teams, email-to-task, calendar feed; Stripe per-seat billing.**
6. **Beta with 3–5 real teams** (an agency, a clinic, an ops team), then a public launch.

## Open questions for the owner

1. Which first market to talk to: agencies, clinics or salons, property management, or office operations?
2. Should Trevana Family and Team share one login from day one, or later?
3. A time-tracking field, actual hours logged against estimates: yes or no? It's useful for agencies, but it can feel like surveillance.
4. Guests (clients) seeing shared projects: at launch, or later?
5. A pricing check: compare per-seat prices of the closest competitors before setting Pro's price.
