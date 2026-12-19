/**
 * Setting up Trevana Focus: the first thing a new Focus account does. Focus
 * is for adults, so it asks for the 18+ confirmation (the API requires it),
 * and takes the time zone from the browser. Then the first goal.
 */
import { useMutation } from "@tanstack/react-query";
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
import { useRouter } from "expo-router";
import { useState } from "react";
import { browserZone } from "../../src/features/dates";
import { useApi, useRefreshFocus, useSession } from "../../src/state/AppProvider";
import { colors, spacing } from "../../src/theme";

export default function Welcome() {
  const api = useApi();
  const router = useRouter();
  const refresh = useRefreshFocus();
  const { session, signOut } = useSession();
  const [adult, setAdult] = useState(false);
  const zone = browserZone();

  const start = useMutation({
    mutationFn: () => api.updateProfile({ timeZone: zone, ageConfirmed: true }),
    onSuccess: async () => {
      await refresh();
      router.replace("/goal/new");
    },
  });

  return (
    <Screen
      header={
        <GradientHeader>
          <AppText variant="h1" color={colors.onGradient} accessibilityRole="header">
            {`Welcome, ${session?.user.displayName.split(" ")[0] ?? ""}`}
          </AppText>
          <AppText color={colors.onGradient}>
            Pick a goal, get a plan that fits your week, and see every day whether you're on pace.
          </AppText>
        </GradientHeader>
      }
    >
      <Card style={{ gap: spacing.lg }}>
        <AppText variant="h2">Before you start</AppText>
        <AppText color={colors.textMuted}>
          Trevana Focus is a planning coach, not a medical or financial adviser. It's for adults.
        </AppText>
        <Checkbox label="I'm 18 or older" checked={adult} onToggle={() => setAdult((a) => !a)} />
        <AppText variant="caption" color={colors.textMuted}>
          {`Your day runs on ${zone} time. You get 30 days of Gold free: up to 5 goals, no card needed.`}
        </AppText>
        <ErrorText message={errorMessage(start.error)} />
        <Button
          title="Start my first goal"
          onPress={() => start.mutate()}
          loading={start.isPending}
          disabled={!adult}
        />
      </Card>
      <Button
        title="Sign out"
        variant="ghost"
        onPress={() => void signOut().then(() => router.replace("/sign-in"))}
      />
    </Screen>
  );
}
