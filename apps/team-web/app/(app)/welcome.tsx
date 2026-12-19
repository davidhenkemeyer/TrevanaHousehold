/**
 * Creating a workspace: the first thing a new Trevana Team account does (and
 * "New workspace" from Settings). The creator becomes its admin, with a
 * General team and 30 days of Pro.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AppText,
  BackLink,
  Button,
  Card,
  ErrorText,
  GradientHeader,
  Screen,
  TextField,
  errorMessage,
} from "@trevana/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useApi, useMyWorkspaces, useSession, useWorkspace } from "../../src/state/AppProvider";
import { colors, spacing } from "../../src/theme";

const browserZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Chicago";
  } catch {
    return "America/Chicago";
  }
};

export default function Welcome() {
  const api = useApi();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { session, signOut } = useSession();
  const mine = useMyWorkspaces();
  const { chooseWorkspace } = useWorkspace();
  const [name, setName] = useState("");
  const hasOne = (mine.data?.workspaces.length ?? 0) > 0;

  const create = useMutation({
    mutationFn: () => api.createWorkspace({ name: name.trim(), timeZone: browserZone() }),
    onSuccess: async (detail) => {
      await chooseWorkspace(detail.workspace.id);
      await queryClient.invalidateQueries({ queryKey: ["workspaces"] });
      router.replace("/");
    },
  });

  return (
    <Screen
      header={
        <GradientHeader>
          {hasOne && <BackLink onPress={() => router.back()} />}
          <AppText variant="h1" color={colors.onGradient} accessibilityRole="header">
            {hasOne ? "New workspace" : `Welcome, ${session?.user.displayName ?? ""}`}
          </AppText>
          <AppText color={colors.onGradient}>
            A workspace is your office or company. You can add teams inside it.
          </AppText>
        </GradientHeader>
      }
    >
      <Card style={{ gap: spacing.lg }}>
        <TextField
          label="Workspace name"
          value={name}
          onChangeText={setName}
          placeholder="Northwind Office"
          onSubmitEditing={() => name.trim() && create.mutate()}
        />
        <AppText variant="caption" color={colors.textMuted}>
          {`Free for up to 5 people. Every workspace starts with 30 days of Pro, no card needed. Time zone: ${browserZone()}.`}
        </AppText>
        <ErrorText message={errorMessage(create.error)} />
        <Button
          title="Create workspace"
          onPress={() => create.mutate()}
          loading={create.isPending}
          disabled={name.trim() === ""}
        />
      </Card>
      {!hasOne && (
        <Card style={{ gap: spacing.sm }}>
          <AppText variant="bodyStrong">Joining a colleague's workspace?</AppText>
          <AppText color={colors.textMuted}>
            Open the invitation link from your email. It brings you straight in.
          </AppText>
          <Button
            title="Sign out"
            variant="ghost"
            onPress={() => void signOut().then(() => router.replace("/sign-in"))}
          />
        </Card>
      )}
    </Screen>
  );
}
