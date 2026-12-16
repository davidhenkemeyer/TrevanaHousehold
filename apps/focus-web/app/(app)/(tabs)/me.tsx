/**
 * Me: the daily email (on or off, and when), the time zone, what the coach
 * knows about you (each fact deletable), the plan, the password, and
 * signing out.
 */
import { useMutation, useQuery } from "@tanstack/react-query";
import { FACT_KIND_LABELS, FACT_KINDS } from "@trevana/focus-domain";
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
import { View } from "react-native";
import { browserZone } from "../../../src/features/dates";
import {
  useApi,
  useFocusProfile,
  useRefreshFocus,
  useSession,
} from "../../../src/state/AppProvider";
import { useServerFeatures } from "../../../src/state/serverFeatures";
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
      {p && <CoachFacts />}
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

/** What the coach has learned about you, grouped by kind; each can be deleted. */
function CoachFacts() {
  const api = useApi();
  const { coach } = useServerFeatures();
  const facts = useQuery({ queryKey: ["coachFacts"], queryFn: () => api.coachFacts() });
  const remove = useMutation({
    mutationFn: (id: string) => api.deleteCoachFact(id),
    onSuccess: () => facts.refetch(),
  });
  const list = facts.data?.facts ?? [];
  // Shown when there's a coach, or facts from when there was one.
  if (!coach && list.length === 0) return null;
  return (
    <Section
      title="What your coach knows"
      hint="Things you've told your coach, used to plan every goal. Delete anything you'd rather it didn't use."
    >
      <ErrorText message={errorMessage(facts.error ?? remove.error)} />
      {facts.data && list.length === 0 && (
        <AppText color={colors.textMuted}>Nothing yet. Your coach learns as you talk.</AppText>
      )}
      {FACT_KINDS.map((kind) => {
        const ofKind = list.filter((f) => f.kind === kind);
        if (ofKind.length === 0) return null;
        return (
          <View key={kind} style={{ gap: spacing.xs }}>
            <AppText variant="caption" color={colors.textMuted}>
              {FACT_KIND_LABELS[kind]}
            </AppText>
            {ofKind.map((fact) => (
              <View
                key={fact.id}
                style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}
              >
                <AppText style={{ flex: 1 }}>{fact.text}</AppText>
                <Button
                  title="Delete"
                  variant="ghost"
                  loading={remove.isPending && remove.variables === fact.id}
                  onPress={() => remove.mutate(fact.id)}
                />
              </View>
            ))}
          </View>
        );
      })}
    </Section>
  );
}
