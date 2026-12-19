/**
 * Trevana Team's landing page: the words, screens, and prices a signed-out
 * visitor sees at team.trevana.app (LandingPage in @trevana/ui). Limits and
 * the trial come from packages/team-domain/src/plans.ts.
 */
import { TEAM_PLAN_LIMITS, TEAM_TRIAL_DAYS } from "@trevana/team-domain";
import type { LandingContent } from "@trevana/ui";

const free = TEAM_PLAN_LIMITS.FREE;

export const PRO_PER_PERSON_YEARLY = "$6";
export const PRO_PER_PERSON_MONTHLY = "$8";

export const LANDING: LandingContent = {
  headline: "The work your team does every week, done on time",
  subhead:
    "Trevana Team keeps recurring work, one-off tasks, and reviews on one board, shows each person what's theirs today, and makes it obvious when someone has too much on.",
  trialLine: `Every workspace starts with ${TEAM_TRIAL_DAYS} days of Pro free. No card needed.`,
  video: {
    src: "/landing/trevana-team.mp4",
    poster: "/landing/trevana-team-poster.jpg",
    label: "A 50-second tour of Trevana Team",
  },
  features: [
    {
      title: "Today, for each person",
      body: "Everyone starts the day with their own list: what's due, what's overdue, and what's waiting for their review.",
      image: "/landing/team-today.jpg",
      alt: "The Today screen with tasks due and a review waiting",
    },
    {
      title: "One board for the team",
      body: "To do, in progress, in review, done. Work moves through its actions, so a review step is never skipped.",
      image: "/landing/team-board.jpg",
      alt: "The team board with tasks in four columns",
    },
    {
      title: "Checklists, reviews, and time",
      body: "Each task has its steps, a reviewer who approves it or sends it back with a note, and the time logged against its estimate.",
      image: "/landing/team-task.jpg",
      alt: "A task with a checklist, a reviewer, and time logged",
    },
  ],
  plans: [
    {
      name: "Free",
      price: "$0",
      per: "forever",
      features: [
        `Up to ${free.maxMembers} people`,
        `${free.maxTeams} team`,
        "Tasks, the board, and review",
        "Time tracking",
        `${free.historyDays} days of history`,
      ],
    },
    {
      name: "Pro",
      price: PRO_PER_PERSON_YEARLY,
      per: "/ person / month",
      note: `billed yearly, or ${PRO_PER_PERSON_MONTHLY} month to month`,
      featured: true,
      features: [
        "Unlimited people and teams",
        "Sprints, burndown, and velocity",
        "Workload view and time off",
        "Full history",
      ],
    },
  ],
  pricingNote: "No seat minimums. Prices in US dollars, plus any sales tax.",
  otherApps: [
    { name: "Trevana Family", line: "Chores and habits at home", url: "https://trevana.app" },
    {
      name: "Trevana Focus",
      line: "Your own goals, with a plan",
      url: "https://focus.trevana.app",
    },
  ],
};
