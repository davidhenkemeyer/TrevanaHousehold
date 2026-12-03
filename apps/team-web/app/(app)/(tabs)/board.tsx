/**
 * A team's board: To do, In progress, In review, and Done (recent), side by
 * side on a wide screen and stacked on a phone. Moving a task between columns
 * happens through its actions (Start, Mark done, Approve), so the API's rules
 * (and the review step) always apply.
 */
import { useQuery } from "@tanstack/react-query";
import {
  AppText,
  Button,
  ChoiceChips,
  ErrorText,
  GradientHeader,
  Screen,
  errorMessage,
} from "@trevana/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { RefreshControl, View, useWindowDimensions } from "react-native";
import { TaskCard } from "../../../src/features/TaskCard";
import { BOARD_COLUMNS, COLUMN_LABELS, byColumn } from "../../../src/features/tasks";
import { useApi, useWorkspace } from "../../../src/state/AppProvider";
import { colors, spacing } from "../../../src/theme";

export default function Board() {
  const api = useApi();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const { workspaceId, detail, memberId } = useWorkspace();
  const teams = detail.data?.teams ?? [];
  const myTeam = teams.find((t) => memberId && t.memberIds.includes(memberId)) ?? teams[0];
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const teamId = picked ?? myTeam?.id;

  const tasks = useQuery({
    queryKey: ["tasks", workspaceId, teamId, "board"],
    queryFn: () => api.tasks(workspaceId!, { teamId: teamId!, includeClosed: "true" }),
    enabled: workspaceId !== undefined && teamId !== undefined,
  });
  const columns = byColumn(tasks.data?.tasks ?? []);

  return (
    <Screen
      refreshControl={
        <RefreshControl refreshing={tasks.isRefetching} onRefresh={() => void tasks.refetch()} />
      }
      header={
        <GradientHeader>
          <AppText variant="h1" color={colors.onGradient} accessibilityRole="header">
            Board
          </AppText>
          <AppText color={colors.onGradient}>
            {teams.find((t) => t.id === teamId)?.name ?? ""}
          </AppText>
        </GradientHeader>
      }
    >
      {teams.length > 1 && teamId && (
        <ChoiceChips
          options={teams.map((t) => ({ value: t.id, label: t.name }))}
          value={teamId}
          onChange={setPicked}
        />
      )}
      <Button title="New task" onPress={() => router.push(`/task/new?teamId=${teamId ?? ""}`)} />
      <ErrorText message={errorMessage(tasks.error)} />
      <View
        style={{
          flexDirection: wide ? "row" : "column",
          gap: spacing.lg,
          alignItems: "flex-start",
        }}
      >
        {BOARD_COLUMNS.map((column) => (
          <View
            key={column}
            style={{
              flex: wide ? 1 : undefined,
              width: wide ? undefined : "100%",
              gap: spacing.sm,
            }}
          >
            <AppText variant="bodyStrong" color={colors.textMuted} accessibilityRole="header">
              {`${COLUMN_LABELS[column]} · ${columns[column].length}`}
            </AppText>
            {columns[column].length === 0 ? (
              <AppText variant="caption" color={colors.textMuted}>
                Nothing here.
              </AppText>
            ) : (
              columns[column].map((task) => (
                <TaskCard key={task.id} task={task} detail={detail.data} />
              ))
            )}
          </View>
        ))}
      </View>
    </Screen>
  );
}
