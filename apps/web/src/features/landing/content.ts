/**
 * Trevana Family's landing page: the words, screens, and prices a
 * signed-out visitor sees at trevana.app (LandingPage in @trevana/ui).
 *
 * Plans and limits come from packages/domain/src/plans.ts (Basic 2 for new
 * families); the prices match the terms of service (legal/content.ts),
 * which content.test.ts checks.
 */
import {
  BASIC_TERMS,
  CURRENT_BASIC_TERMS,
  STARTER_CHORES,
  TRIAL_DAYS,
  isBasicStarter,
} from "@trevana/domain";
import type { LandingContent } from "@trevana/ui";

const basic = BASIC_TERMS[CURRENT_BASIC_TERMS].limits;
const plural = (n: number | null, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export const PRO_MONTHLY = "$4.99";
export const PRO_YEARLY = "$34.99";

export const LANDING: LandingContent = {
  headline: "Chores that get done, without the nagging",
  subhead:
    "Trevana Family shares out the week's chores by what each person can handle, shows kids exactly what's theirs today, and turns finishing them into progress they can see.",
  trialLine: `Every family starts with ${TRIAL_DAYS} days of Pro free. No card needed.`,
  video: {
    src: "/landing/trevana-family.mp4",
    poster: "/landing/trevana-family-poster.jpg",
    label: "A 54-second tour of Trevana Family",
  },
  features: [
    {
      title: "Each kid sees just their day",
      body: "No chart on the fridge to argue over. Each person opens the app to what's theirs today, with a checklist and what it earns.",
      image: "/landing/family-today-kid.jpg",
      alt: "A kid's Today screen with three chores, a checklist, and points",
    },
    {
      title: "Fair by capacity",
      body: "Daily, weekly, monthly, or yearly chores are shared out automatically: parents get more, young kids get less, and nobody gets everything on one day.",
      image: "/landing/family-chores.jpg",
      alt: "The chore list with how often each chore repeats and who it goes to",
    },
    {
      title: "Check it in a swipe",
      body: "Kids mark a chore done, with a photo if you like. You approve it, or send it back with a note, in one swipe.",
      image: "/landing/family-review.jpg",
      alt: "The review queue with a finished chore waiting for a parent",
    },
    {
      title: "Progress that's never taken away",
      body: "XP, levels, streaks, and badges for routine chores; points or real money for extra jobs. Nothing earned is ever deducted, and there are no sibling leaderboards.",
      image: "/landing/family-progress-kid.jpg",
      alt: "A kid's progress: level, XP, streak, and badges",
    },
  ],
  plans: [
    {
      name: "Basic",
      price: "$0",
      per: "forever",
      features: [
        `${plural(basic.maxParents, "parent")} and ${plural(basic.maxKids, "kid")}`,
        "Scheduling by capacity and review",
        "Points, XP, levels, and streaks",
        `${STARTER_CHORES.filter(isBasicStarter).length} starter chores`,
        `${plural(basic.historyDays, "day")} of history`,
      ],
    },
    {
      name: "Pro",
      price: PRO_MONTHLY,
      per: "/ month",
      note: `or ${PRO_YEARLY} a year, for the whole family`,
      featured: true,
      features: [
        "Everyone in the family",
        "Photo proof and real money",
        "Rewards, the job board, and badges",
        "Daily texts and full history",
        "The full starter list",
      ],
    },
  ],
  pricingNote: "Prices in US dollars, plus any sales tax. Cancel any time.",
  otherApps: [
    {
      name: "Trevana Team",
      line: "Recurring work for office teams",
      url: "https://team.trevana.app",
    },
    {
      name: "Trevana Focus",
      line: "Your own goals, with a plan",
      url: "https://focus.trevana.app",
    },
  ],
};
