/** One task in a list or on the board: number, title, who, when. Opens the task. */
import type { Task, WorkspaceDetail } from "@trevana/team-contracts";
import { TASK_STATUS_LABELS } from "@trevana/team-domain";
import { AppText, Card, Chip } from "@trevana/ui";
import { useRouter } from "expo-router";
import { Pressable, View } from "react-native";
import { colors, spacing } from "../theme";
import { dueLabel, nameOf, timeLabel } from "./tasks";

export function TaskCard({
  task,
  detail,
  showStatus = false,
}: {
  task: Task;
  detail: WorkspaceDetail | undefined;
  showStatus?: boolean;
}) {
  const router = useRouter();
  const due = dueLabel(task, new Date());
  const time = timeLabel(task);
  const who =
    task.assigneeIds.length === 0
      ? "Up for grabs"
      : task.assigneeIds.map((id) => nameOf(detail, id)).join(", ");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Task ${task.number}: ${task.title}`}
      onPress={() => router.push(`/task/${task.id}`)}
    >
      <Card style={{ gap: spacing.xs }}>
        <View style={{ flexDirection: "row", gap: spacing.sm, alignItems: "center" }}>
          <AppText variant="caption" color={colors.textMuted}>{`#${task.number}`}</AppText>
          {showStatus && <Chip label={TASK_STATUS_LABELS[task.status].toUpperCase()} />}
          {task.status === "IN_REVIEW" && !showStatus && (
            <Chip label="IN REVIEW" color={colors.info} />
          )}
        </View>
        <AppText variant="bodyStrong">{task.title}</AppText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.md }}>
          <AppText variant="caption" color={colors.textMuted}>
            {who}
          </AppText>
          {due && (
            <AppText variant="caption" color={task.overdue ? colors.danger : colors.textMuted}>
              {due}
            </AppText>
          )}
          {time && (
            <AppText variant="caption" color={colors.textMuted}>
              {time}
            </AppText>
          )}
          {task.commentCount > 0 && (
            <AppText variant="caption" color={colors.textMuted}>
              {`${task.commentCount} ${task.commentCount === 1 ? "comment" : "comments"}`}
            </AppText>
          )}
        </View>
      </Card>
    </Pressable>
  );
}
