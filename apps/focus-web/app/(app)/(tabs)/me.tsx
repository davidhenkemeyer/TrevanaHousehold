/**
 * Me: the daily email (on or off, and when), the time zone, the plan, the
 * password, and signing out.
 */
import { useMutation } from "@tanstack/react-query";
import {
  AppText,
  Button,
  Card,
  ChoiceChips,
  ErrorText,
  GradientHeader,
  Screen,
  Section,
  ToggleRow,
  errorMessage,
} from "@trevana/ui";
import { useRouter } from "expo-router";
import { browserZone } from "../../../src/features/dates";
import {
  useApi,
  useFocusProfile,
  useRefreshFocus,
  useSession,
} from "../../../src/state/AppProvider";
import { colors, spacing } from "../../../src/theme";

const TIMES = ["06:00", "06:30", "07:00", "07:30", "08:00", "09:00"] as const;
const label = (time: string) => {
  const [h, m] = time.split(":").map(Number) as [number, number];
  return `${h > 12 ? h - 12 : h}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
};

export default function MeScreen() {
  const api = useApi();
  const router = useRouter();
  const refresh = useRefreshFocus();
  const { session, signOut } = useSession();
  const profile = useFocusProfile();
  const p = profile.data;
  const update = useMutation({
    mutationFn: api.updateProfile,
    onSuccess: () => refresh(),
  });
  const zone = browserZone();

  return (
    <Screen
      header={
        <GradientHeader>
          <AppText variant="h1" color={colors.onGradient} accessibilityRole="header">
            {session?.user.displayName ?? "Me"}
          </AppText>
          <AppText color={colors.onGradient}>{session?.user.email ?? ""}</AppText>
        </GradientHeader>
      }
    >
      <ErrorText message={errorMessage(profile.error ?? update.error)} />
      {p && (
        <Section title="Daily email" hint="Your steps for the day and how each goal is pacing.">
          <ToggleRow
            label="Send me the daily email"
            value={p.digestEmail}
            onChange={(on) => update.mutate({ digestEmail: on })}
          />
          {p.digestEmail && (
            <ChoiceChips
              options={TIMES.map((t) => ({ value: t, label: label(t) }))}
              value={(TIMES as readonly string[]).includes(p.digestTime) ? p.digestTime : "07:30"}
              onChange={(t) => update.mutate({ digestTime: t })}
            />
          )}
          {session?.user.email && !session.user.emailVerified && (
            <AppText variant="caption" color={colors.textMuted}>
              Daily emails go only to confirmed addresses. Use the link in your confirmation email.
            </AppText>
          )}
        </Section>
      )}
      {p && (
        <Section title="Time zone">
          <AppText>{p.timeZone}</AppText>
          {p.timeZone !== zone && (
            <Button
              title={`Switch to ${zone}`}
              variant="secondary"
              onPress={() => update.mutate({ timeZone: zone })}
            />
          )}
        </Section>
      )}
      {p && (
        <Section title="Your plan">
          <AppText>
            {p.plan.tier
              ? `${p.plan.tier[0]}${p.plan.tier.slice(1).toLowerCase()}${p.plan.reason === "TRIAL" ? " (free trial)" : ""}: up to ${p.plan.maxActiveGoals} active goals.`
              : "Your free trial has ended. Plans are coming soon."}
          </AppText>
          {p.plan.endsAt && (
            <AppText variant="caption" color={colors.textMuted}>
              {`${p.plan.reason === "TRIAL" ? "Trial ends" : "Renews"} ${new Date(p.plan.endsAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}`}
            </AppText>
          )}
          <AppText variant="caption" color={colors.textMuted}>
            Basic: 1 goal, $3.99 a month. Silver: 3 goals, $6.99. Gold: 5 goals, $9.99.
          </AppText>
        </Section>
      )}
      <Card style={{ gap: spacing.sm }}>
        <Button
          title="Change password"
          variant="secondary"
          onPress={() => router.push("/password")}
        />
        <Button title="Sign out" variant="ghost" onPress={() => void signOut()} />
      </Card>
    </Screen>
  );
}
