/**
 * Goals: one card per goal with its progress bar, pace, and streak, active
 * ones first. New goal opens the example goals. Each goal is separate: its
 * own plan, progress, and history.
 */
import { useQuery } from "@tanstack/react-query";
import type { FocusPlanDto, GoalDto } from "@trevana/focus-contracts";
import {
  AppText,
  Button,
  Card,
  ErrorText,
  GradientHeader,
  Screen,
  Section,
  errorMessage,
} from "@trevana/ui";
import { Link, useRouter } from "expo-router";
import { Pressable, RefreshControl } from "react-native";
import { PaceText, ProgressBar, StreakText } from "../../../src/features/GoalBits";
import { useApi } from "../../../src/state/AppProvider";
import { colors, spacing } from "../../../src/theme";

export default function GoalsScreen() {
  const api = useApi();
  const router = useRouter();
  const goals = useQuery({ queryKey: ["goals"], queryFn: () => api.goals() });
  const list = goals.data?.goals ?? [];
  const active = list.filter((g) => g.status === "ACTIVE" && !g.pausedByPlan);
  // Active, but over the plan's limit: paused by the plan until it grows.
  const pausedByPlan = list.filter((g) => g.status === "ACTIVE" && g.pausedByPlan);
  const paused = list.filter((g) => g.status === "PAUSED");
  const finished = list.filter((g) => g.status === "DONE" || g.status === "ARCHIVED");
  const plan = goals.data?.plan;
  const full = plan !== undefined && active.length + pausedByPlan.length >= plan.maxActiveGoals;

  return (
    <Screen
      refreshControl={
        <RefreshControl refreshing={goals.isRefetching} onRefresh={() => void goals.refetch()} />
      }
      header={
        <GradientHeader>
          <AppText variant="h1" color={colors.onGradient} accessibilityRole="header">
            Goals
          </AppText>
          {plan && <AppText color={colors.onGradient}>{planLine(plan, active.length)}</AppText>}
        </GradientHeader>
      }
    >
      <ErrorText message={errorMessage(goals.error)} />
      <Button title="New goal" onPress={() => router.push("/goal/new")} disabled={full} />
      {full && (
        <AppText variant="caption" color={colors.textMuted}>
          {plan.maxActiveGoals === 0
            ? "Your trial has ended. Choose a plan to keep going; nothing you've done is lost."
            : "You're at your plan's limit. Pause or finish a goal to start another, or choose a bigger plan."}
        </AppText>
      )}
      {plan && (full || plan.tier === null || plan.reason === "TRIAL") && (
        <Button title="See plans" variant="secondary" onPress={() => router.push("/plan")} />
      )}
      {active.map((g) => (
        <GoalCard key={g.id} goal={g} />
      ))}
      {pausedByPlan.length > 0 && (
        <Section
          title="Paused by your plan"
          hint={`Your plan covers ${plan?.maxActiveGoals ?? 0} active ${plan?.maxActiveGoals === 1 ? "goal" : "goals"}. A bigger plan brings these back, or pause another goal to swap. Nothing is lost.`}
        >
          {pausedByPlan.map((g) => (
            <GoalCard key={g.id} goal={g} compact />
          ))}
        </Section>
      )}
      {paused.length > 0 && (
        <Section title="Paused">
          {paused.map((g) => (
            <GoalCard key={g.id} goal={g} compact />
          ))}
        </Section>
      )}
      {finished.length > 0 && (
        <Section title="Finished and archived">
          {finished.map((g) => (
            <GoalCard key={g.id} goal={g} compact />
          ))}
        </Section>
      )}
    </Screen>
  );
}

function GoalCard({ goal, compact = false }: { goal: GoalDto; compact?: boolean }) {
  const body = (
    <Pressable accessibilityRole="link" style={{ gap: spacing.sm }}>
      <AppText variant={compact ? "bodyStrong" : "h2"}>{goal.title}</AppText>
      <ProgressBar percent={goal.progress.percent} pace={goal.progress.pace} />
      <PaceText
        pace={goal.progress.pace}
        text={`${goal.progress.summary} · ${goal.progress.paceText}`}
      />
      {!compact && <StreakText streak={goal.streak} />}
    </Pressable>
  );
  return (
    <Link href={`/goal/${goal.id}`} asChild>
      {compact ? body : <Card>{body}</Card>}
    </Link>
  );
}

function planLine(plan: FocusPlanDto, active: number): string {
  if (!plan.tier) return "No plan";
  const name = plan.tier[0] + plan.tier.slice(1).toLowerCase();
  const ends = plan.endsAt
    ? ` · trial ends ${new Date(plan.endsAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
    : "";
  return plan.reason === "TRIAL"
    ? `${name} trial: ${active} of ${plan.maxActiveGoals} goals${ends}`
    : `${name}: ${active} of ${plan.maxActiveGoals} goals`;
}
