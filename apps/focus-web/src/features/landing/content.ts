/**
 * Trevana Focus's landing page: the words, screens, and prices a signed-out
 * visitor sees at focus.trevana.app (LandingPage in @trevana/ui). Goal limits
 * and the trial come from packages/focus-domain/src/plans.ts; the prices
 * match the terms of service.
 */
import { FOCUS_GOAL_LIMITS, FOCUS_TRIAL_DAYS } from "@trevana/focus-domain";
import type { LandingContent } from "@trevana/ui";

const goals = (n: number) => (n === 1 ? "1 active goal" : `${n} active goals`);

export const PRICES = {
  BASIC: { monthly: "$3.99", yearly: "$29.99" },
  SILVER: { monthly: "$6.99", yearly: "$54.99" },
  GOLD: { monthly: "$9.99", yearly: "$79.99" },
} as const;

export const LANDING: LandingContent = {
  headline: "Goals with a plan that fits your week",
  subhead:
    "Pick a goal (running, reading, saving, a habit), get small steps that fit your schedule, and see every day whether you're on pace.",
  trialLine: `Start with ${FOCUS_TRIAL_DAYS} days of Gold free. No card needed. For adults (18+).`,
  video: {
    src: "/landing/trevana-focus.mp4",
    poster: "/landing/trevana-focus-poster.jpg",
    label: "A 54-second tour of Trevana Focus",
  },
  features: [
    {
      title: "Today's plan, in one place",
      body: "The steps you planned for today, across every goal. Check them off in a tap; a step that counts toward a goal moves it forward.",
      image: "/landing/focus-today.jpg",
      alt: "The Today screen with the day's steps and a streak",
    },
    {
      title: "Know whether you're on pace",
      body: "Each goal draws the line from where you started to where you're going, so you can see if you're ahead, on track, or slipping.",
      image: "/landing/focus-goal.jpg",
      alt: "A goal with its progress against the pace line",
    },
    {
      title: "Start from a template",
      body: "Run a 5K, read 12 books, save for something: start from a template with sensible steps, then make it yours.",
      image: "/landing/focus-new-goal.jpg",
      alt: "Choosing a goal template",
    },
  ],
  plans: (["BASIC", "SILVER", "GOLD"] as const).map((tier) => ({
    name: tier === "BASIC" ? "Basic" : tier === "SILVER" ? "Silver" : "Gold",
    price: PRICES[tier].monthly,
    per: "/ month",
    note: `or ${PRICES[tier].yearly} a year`,
    featured: tier === "SILVER",
    features: [goals(FOCUS_GOAL_LIMITS[tier]), "Daily plan, pace, and streaks", "The daily email"],
  })),
  pricingNote: "Prices in US dollars, plus any sales tax. Cancel any time.",
  otherApps: [
    { name: "Trevana Family", line: "Chores and habits at home", url: "https://trevana.app" },
    {
      name: "Trevana Team",
      line: "Recurring work for office teams",
      url: "https://team.trevana.app",
    },
  ],
};
