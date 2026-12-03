/**
 * A team's board: To do, In progress, In review, and Done (recent). The
 * screen uses the wide layout, and the columns fit the space they get: four
 * side by side on a desktop, two by two on a tablet, stacked on a phone
 * (boardColumnsPerRow). Moving a task between columns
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
import { RefreshControl, View } from "react-native";
import { TaskCard } from "../../../src/features/TaskCard";
import {
  BOARD_COLUMNS,
  COLUMN_LABELS,
  boardColumnsPerRow,
  byColumn,
} from "../../../src/features/tasks";
import { useApi, useWorkspace } from "../../../src/state/AppProvider";
import { colors, spacing } from "../../../src/theme";

export default function Board() {
  const api = useApi();
  const router = useRouter();
  // The board's own width (the screen's content, not the window), measured on layout.
  const [boardWidth, setBoardWidth] = useState(0);
  const perRow = boardColumnsPerRow(boardWidth, spacing.lg);
  const columnWidth = (boardWidth - (perRow - 1) * spacing.lg) / perRow;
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
      width="wide"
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
      <View style={perRow > 1 ? { alignSelf: "flex-start", minWidth: 220 } : undefined}>
        <Button title="New task" onPress={() => router.push(`/task/new?teamId=${teamId ?? ""}`)} />
      </View>
      <ErrorText message={errorMessage(tasks.error)} />
      <View
        onLayout={(e) => setBoardWidth(e.nativeEvent.layout.width)}
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          gap: spacing.lg,
          alignItems: "flex-start",
        }}
      >
        {BOARD_COLUMNS.map((column) => (
          <View
            key={column}
            style={{
              width: perRow === 1 || boardWidth === 0 ? "100%" : columnWidth,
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
