/**
 * Today: every active goal's steps for today, checked off with one tap, with
 * each goal's pace and the overall streak. The quick-log button opens the
 * goal's log (a weight, an amount, a book).
 */
import { useMutation, useQuery } from "@tanstack/react-query";
import type { FocusToday } from "@trevana/focus-contracts";
import {
  AppText,
  Button,
  Card,
  Checkbox,
  ErrorText,
  GradientHeader,
  Screen,
  errorMessage,
} from "@trevana/ui";
import { Link, useRouter } from "expo-router";
import { Pressable, RefreshControl, View } from "react-native";
import { PaceText, StreakText } from "../../../src/features/GoalBits";
import { longDate } from "../../../src/features/dates";
import { useApi, useRefreshFocus, useSession } from "../../../src/state/AppProvider";
import { colors, spacing } from "../../../src/theme";
import { todayStepLabel } from "../../../src/features/steps";

export default function TodayScreen() {
  const api = useApi();
  const router = useRouter();
  const refresh = useRefreshFocus();
  const { session } = useSession();
  const today = useQuery({ queryKey: ["today", "now"], queryFn: () => api.today() });
  const t = today.data;

  const toggle = useMutation({
    mutationFn: (v: { planItemId: string; done: boolean }) =>
      v.done
        ? api.uncheck({ planItemId: v.planItemId, date: t!.date })
        : api.checkIn({ planItemId: v.planItemId, date: t!.date }),
    onSettled: () => refresh(),
  });

  const steps = t?.goals.reduce((n, g) => n + g.items.length, 0) ?? 0;
  const done = t?.goals.reduce((n, g) => n + g.items.filter((i) => i.done).length, 0) ?? 0;

  return (
    <Screen
      refreshControl={
        <RefreshControl refreshing={today.isRefetching} onRefresh={() => void today.refetch()} />
      }
      header={
        <GradientHeader>
          <AppText variant="h1" color={colors.onGradient} accessibilityRole="header">
            {`Hi ${session?.user.displayName.split(" ")[0] ?? ""}!`}
          </AppText>
          {t && (
            <AppText color={colors.onGradient}>{`${longDate(t.date)} · ${streakLine(t)}`}</AppText>
          )}
          {t && steps > 0 && (
            <AppText variant="bodyStrong" color={colors.onGradient}>
              {done === steps ? "All done for today. Nice work." : `${done} of ${steps} done`}
            </AppText>
          )}
        </GradientHeader>
      }
    >
      <ErrorText message={errorMessage(today.error ?? toggle.error)} />
      {t && t.goals.length === 0 && (
        <Card style={{ gap: spacing.md, alignItems: "center" }}>
          <AppText variant="h2">No active goals</AppText>
          <AppText color={colors.textMuted}>
            Start one, and its steps show up here every day.
          </AppText>
          <Button title="Start a goal" onPress={() => router.push("/goal/new")} />
        </Card>
      )}
      {t?.goals.map((g) => (
        <Card key={g.goalId} style={{ gap: spacing.md }}>
          <Link href={`/goal/${g.goalId}`} asChild>
            <Pressable accessibilityRole="link" style={{ gap: spacing.xs }}>
              <AppText variant="h2">{g.title}</AppText>
              <PaceText pace={g.pace} text={`${g.summary} · ${g.paceText}`} />
              <StreakText streak={g.streak} />
            </Pressable>
          </Link>
          {g.items.length === 0 ? (
            <AppText color={colors.textMuted}>Nothing planned today. Rest counts too.</AppText>
          ) : (
            <View style={{ gap: spacing.sm }}>
              {g.items.map((item) => (
                <Checkbox
                  key={item.planItemId}
                  label={todayStepLabel(item)}
                  checked={item.done}
                  onToggle={() => toggle.mutate({ planItemId: item.planItemId, done: item.done })}
                />
              ))}
            </View>
          )}
          {g.logLabel && (
            <Button
              title={g.logLabel}
              variant="secondary"
              onPress={() => router.push(`/goal/${g.goalId}?log=1`)}
            />
          )}
        </Card>
      ))}
      {t && t.goals.some((g) => g.items.some((i) => i.isKey)) && (
        <AppText variant="caption" color={colors.textMuted}>
          ★ The key step: do it, and the day counts for your streak.
        </AppText>
      )}
    </Screen>
  );
}

function streakLine(t: FocusToday): string {
  const s = t.streak;
  if (s.current === 0) return "Every streak starts with one day";
  return `🔥 ${s.current}-day streak${s.doneToday ? "" : " (today still to do)"}`;
}
