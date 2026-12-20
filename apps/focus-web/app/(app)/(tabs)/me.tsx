/**
 * Me: the daily email (on or off, and when), the time zone, what the coach
 * knows about you (each fact deletable), connecting Claude (and the apps
 * connected), the plan, the password, and signing out.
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
import { apiBaseUrl } from "@trevana/ui/client";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { CONNECT_STEPS, connectionLine, connectorUrl } from "../../../src/features/connect";
import { browserZone } from "../../../src/features/dates";
import { planSummary } from "../../../src/features/plan";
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
      {p && <ConnectClaude timeZone={p.timeZone} />}
      {p && (
        <Section title="Your plan">
          <AppText variant="bodyStrong">{planSummary(p.plan).title}</AppText>
          {planSummary(p.plan).detail && (
            <AppText variant="caption" color={colors.textMuted}>
              {planSummary(p.plan).detail}
            </AppText>
          )}
          <Button
            title={p.plan.paid ? "Plan and billing" : "See plans"}
            variant="secondary"
            onPress={() => router.push("/plan")}
          />
        </Section>
      )}
      <Card style={{ gap: spacing.sm }}>
        <Button
          title="Change password"
          variant="secondary"
          onPress={() => router.push("/password")}
        />
        <Button
          title="Sign out"
          variant="ghost"
          onPress={() => void signOut().then(() => router.replace("/sign-in"))}
        />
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

/**
 * Connecting Claude (the person's own, through Settings > Connectors there):
 * the address to paste, and the apps already connected, each removable.
 */
function ConnectClaude({ timeZone }: { timeZone: string }) {
  const api = useApi();
  const { connector } = useServerFeatures();
  const [copied, setCopied] = useState(false);
  const connections = useQuery({
    queryKey: ["connections"],
    queryFn: () => api.connections(),
    enabled: connector,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.disconnect(id),
    onSuccess: () => connections.refetch(),
  });
  if (!connector) return null;
  const url = connectorUrl(apiBaseUrl());
  const copy = () =>
    void globalThis.navigator?.clipboard?.writeText(url).then(() => setCopied(true));
  const list = connections.data?.connections ?? [];
  return (
    <Section
      title="Use Focus in Claude"
      hint="Connect Trevana Focus to your own Claude, so you can ask about your goals, check in, and plan new ones there."
    >
      <AppText variant="bodyStrong" selectable>
        {url}
      </AppText>
      <Button title={copied ? "Copied" : "Copy the address"} variant="secondary" onPress={copy} />
      {CONNECT_STEPS.map((step, i) => (
        <AppText key={step} color={colors.textMuted}>
          {i + 1}. {step}
        </AppText>
      ))}
      <ErrorText message={errorMessage(connections.error ?? remove.error)} />
      {list.map((c) => (
        <View key={c.id} style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong">
              {c.clientName} ({c.redirectHost})
            </AppText>
            <AppText variant="caption" color={colors.textMuted}>
              {connectionLine(c.createdAt, c.lastUsedAt, new Date(), timeZone)}
            </AppText>
          </View>
          <Button
            title="Disconnect"
            variant="ghost"
            loading={remove.isPending && remove.variables === c.id}
            onPress={() => remove.mutate(c.id)}
          />
        </View>
      ))}
    </Section>
  );
}
