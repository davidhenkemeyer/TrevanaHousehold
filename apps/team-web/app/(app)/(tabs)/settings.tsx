/**
 * Settings: the workspace (name, time tracking, plan), switching between
 * workspaces, and the account. Admins change workspace settings; the API
 * enforces that.
 */
import { useMutation } from "@tanstack/react-query";
import type { TeamPlanDto } from "@trevana/team-contracts";
import { canAdminister } from "@trevana/team-domain";
import {
  AppText,
  Button,
  Card,
  ChoiceChips,
  ErrorText,
  GradientHeader,
  Screen,
  Section,
  TextField,
  ToggleRow,
  errorMessage,
} from "@trevana/ui";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  useApi,
  useRefreshWorkspace,
  useSession,
  useWorkspace,
} from "../../../src/state/AppProvider";
import { colors, spacing } from "../../../src/theme";

function planLine(plan: TeamPlanDto): string {
  const day = (iso: string) =>
    new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  if (plan.tier === "FREE") return "Free: up to 5 people and 1 team.";
  if (plan.reason === "TRIAL" && plan.endsAt) return `Pro trial until ${day(plan.endsAt)}.`;
  return plan.endsAt ? `Pro until ${day(plan.endsAt)}.` : "Pro.";
}

export default function Settings() {
  const api = useApi();
  const router = useRouter();
  const refresh = useRefreshWorkspace();
  const { session, signOut } = useSession();
  const { workspaces, workspaceId, detail, role, chooseWorkspace } = useWorkspace();
  const isAdmin = role !== undefined && canAdminister(role);
  const workspace = detail.data?.workspace;
  const [name, setName] = useState("");
  useEffect(() => setName(workspace?.name ?? ""), [workspace?.name]);

  const update = useMutation({
    mutationFn: (body: { name?: string; timeTracking?: boolean }) =>
      api.updateWorkspace(workspaceId!, body),
    onSuccess: () => void refresh(),
  });
  const list = workspaces.data?.workspaces ?? [];

  return (
    <Screen
      header={
        <GradientHeader>
          <AppText variant="h1" color={colors.onGradient} accessibilityRole="header">
            Settings
          </AppText>
          <AppText color={colors.onGradient}>{workspace?.name ?? ""}</AppText>
        </GradientHeader>
      }
    >
      {workspace && (
        <Section title="Workspace">
          <Card style={{ gap: spacing.md }}>
            <TextField
              label="Name"
              value={name}
              onChangeText={setName}
              editable={isAdmin}
              onSubmitEditing={() => name.trim() && update.mutate({ name: name.trim() })}
            />
            {isAdmin && name.trim() !== workspace.name && name.trim() !== "" && (
              <Button
                title="Save name"
                variant="secondary"
                onPress={() => update.mutate({ name: name.trim() })}
              />
            )}
            <ToggleRow
              label="Time tracking"
              hint="People log hours against tasks, next to the estimate. Each person sees only their own entries and each task's total. Turning it off hides it and keeps what's logged."
              value={workspace.timeTracking}
              onChange={(timeTracking) => update.mutate({ timeTracking })}
              disabled={!isAdmin}
            />
            <ErrorText message={errorMessage(update.error)} />
            <AppText color={colors.textMuted}>{planLine(workspace.plan)}</AppText>
            <AppText variant="caption" color={colors.textMuted}>
              {`Time zone: ${workspace.timeZone}`}
            </AppText>
          </Card>
        </Section>
      )}

      <Section title="Your workspaces">
        {list.length > 1 && workspaceId && (
          <ChoiceChips
            options={list.map((w) => ({ value: w.id, label: w.name }))}
            value={workspaceId}
            onChange={(id) => void chooseWorkspace(id)}
          />
        )}
        <Button title="New workspace" variant="secondary" onPress={() => router.push("/welcome")} />
      </Section>

      <Section
        title="Account"
        hint="One Trevana account works for Trevana Team and Trevana Family."
      >
        <Card style={{ gap: spacing.sm }}>
          <AppText variant="bodyStrong">{session?.user.displayName}</AppText>
          <AppText color={colors.textMuted}>{session?.user.email ?? ""}</AppText>
        </Card>
        <Button
          title="Change password"
          variant="secondary"
          onPress={() => router.push("/password")}
        />
        <Button title="Sign out" variant="ghost" onPress={() => void signOut()} />
      </Section>
    </Screen>
  );
}
