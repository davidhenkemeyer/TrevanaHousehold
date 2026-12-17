/**
 * The plan page's wording (pure, unit-tested): plan names, prices, what the
 * person has now, and what each plan's button does. The API decides
 * everything; this only presents it.
 */
import type { FocusPlanDto } from "@trevana/focus-contracts";
import {
  COACH_MONTHLY_ALLOWANCE_MICROS,
  FOCUS_GOAL_LIMITS,
  type BillingInterval,
  type FocusPlanTier,
} from "@trevana/focus-domain";

/** "BASIC" → "Basic". */
export function tierName(tier: FocusPlanTier): string {
  return tier[0] + tier.slice(1).toLowerCase();
}

/** 399 → "$3.99" (in the price's currency). */
export function money(amount: number, currency = "usd"): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(amount / 100);
}

/** An ISO time as "Jan 5, 2027". */
export function dateLabel(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** What each plan includes, as one line: "3 active goals · $5 of coaching a month". */
export function planIncludes(tier: FocusPlanTier): string {
  const goals = FOCUS_GOAL_LIMITS[tier];
  const coach = money(COACH_MONTHLY_ALLOWANCE_MICROS[tier] / 10_000).replace(".00", "");
  return `${goals} active ${goals === 1 ? "goal" : "goals"} · ${coach} of coaching a month`;
}

/** How much a year saves over twelve months: "Save 37%", or null. */
export function yearlySaving(monthly: number | null, yearly: number | null): string | null {
  if (!monthly || !yearly) return null;
  const saving = Math.round((1 - yearly / (monthly * 12)) * 100);
  return saving > 0 ? `Save ${saving}%` : null;
}

/** The plan as a headline and a detail line. */
export function planSummary(plan: FocusPlanDto): { title: string; detail: string | null } {
  if (!plan.tier) {
    return {
      title: "No plan",
      detail: "Choose a plan to start goals and talk with your coach. Nothing you've done is lost.",
    };
  }
  const name = tierName(plan.tier);
  const ends = plan.endsAt ? dateLabel(plan.endsAt) : null;
  switch (plan.reason) {
    case "TRIAL":
      return {
        title: `${name} (free trial)`,
        detail: plan.paid
          ? `Trial ends ${ends}, then your ${tierName(plan.paid.tier)} plan continues.`
          : `Trial ends ${ends}. Choose a plan to keep going after that.`,
      };
    case "GIFT":
      return { title: `${name} (a gift)`, detail: ends ? `Until ${ends}.` : null };
    default: {
      const paid = plan.paid;
      if (!paid) return { title: name, detail: null };
      const when = dateLabel(paid.periodEndsAt);
      const billed = paid.interval === "year" ? "yearly" : "monthly";
      return {
        title: `${name}, billed ${billed}`,
        detail: paid.willRenew ? `Renews ${when}.` : `Cancelled: ends ${when}.`,
      };
    }
  }
}

export type PlanAction = "current" | "choose" | "switch";

/**
 * What a plan's button does: "current" when it's what they pay for now,
 * "switch" when they pay for another one (the API changes it), and "choose"
 * otherwise (Stripe Checkout).
 */
export function planAction(
  plan: FocusPlanDto,
  tier: FocusPlanTier,
  interval: BillingInterval,
): PlanAction {
  if (!plan.paid) return "choose";
  return plan.paid.tier === tier && plan.paid.interval === interval && plan.paid.willRenew
    ? "current"
    : "switch";
}

/** A line about goals the plan has paused, or null. */
export function pausedLine(plan: FocusPlanDto): string | null {
  const n = plan.goalsPausedByPlan;
  if (n === 0) return null;
  return `${n} ${n === 1 ? "goal is" : "goals are"} paused because your plan covers ${plan.maxActiveGoals}. A bigger plan brings ${n === 1 ? "it" : "them"} back; nothing is lost.`;
}
