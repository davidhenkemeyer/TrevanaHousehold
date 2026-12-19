/**
 * One task: what it is, who's on it, its actions (from the API's
 * availableActions), the checklist, the conversation, the history, and time
 * logged (when the workspace tracks time).
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { TaskDetail } from "@trevana/team-contracts";
import type { TaskAction } from "@trevana/team-domain";
import { TASK_STATUS_LABELS, formatMinutes, parseDuration } from "@trevana/team-domain";
import {
  AppText,
  BackLink,
  Button,
  Card,
  Checkbox,
  Chip,
  ErrorText,
  GradientHeader,
  Screen,
  Section,
  TextField,
  errorMessage,
} from "@trevana/ui";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { TaskForm, initialValues, toBody } from "../../../src/features/TaskForm";
import {
  ACTION_LABELS,
  dueLabel,
  nameOf,
  orderedActions,
  timeLabel,
} from "../../../src/features/tasks";
import { useApi, useWorkspace } from "../../../src/state/AppProvider";
import { colors, spacing } from "../../../src/theme";

const EVENT_WORDS: Record<string, string> = {
  created: "created this task",
  edited: "edited it",
  start: "started",
  stop: "moved it back to To do",
  complete: "marked it done",
  approve: "approved it",
  sendBack: "sent it back",
  cancel: "canceled it",
  reopen: "reopened it",
};

export default function TaskScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const api = useApi();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { workspaceId, detail } = useWorkspace();
  const ws = detail.data;
  const key = ["task", workspaceId, id];
  const task = useQuery({
    queryKey: key,
    queryFn: () => api.task(workspaceId!, id!),
    enabled: workspaceId !== undefined && typeof id === "string",
  });

  const settle = async (next?: TaskDetail) => {
    if (next) queryClient.setQueryData(key, next);
    await queryClient.invalidateQueries({ queryKey: ["today"] });
    await queryClient.invalidateQueries({ queryKey: ["tasks"] });
  };

  const [note, setNote] = useState("");
  const act = useMutation({
    mutationFn: (action: TaskAction) =>
      api.actOnTask(workspaceId!, id!, {
        action,
        expectedVersion: task.data!.task.version,
        ...(note.trim() && { note: note.trim() }),
      }),
    onSuccess: async (next) => {
      setNote("");
      await settle(next);
    },
  });
  const tick = useMutation({
    mutationFn: (index: number) => {
      const checklist = task.data!.task.checklist.map((c, i) =>
        i === index ? { ...c, done: !c.done } : c,
      );
      return api.updateTask(workspaceId!, id!, { checklist });
    },
    onSuccess: (next) => settle(next),
  });
  const [comment, setComment] = useState("");
  const addComment = useMutation({
    mutationFn: () => api.comment(workspaceId!, id!, { body: comment.trim() }),
    onSuccess: async () => {
      setComment("");
      await queryClient.invalidateQueries({ queryKey: key });
    },
  });
  const [time, setTime] = useState("");
  const minutes = parseDuration(time);
  const logTime = useMutation({
    mutationFn: () => api.logTime(workspaceId!, id!, { minutes: minutes! }),
    onSuccess: async () => {
      setTime("");
      await settle();
      await queryClient.invalidateQueries({ queryKey: key });
    },
  });
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState(() => initialValues(ws));
  const [formError, setFormError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (body: Parameters<typeof api.updateTask>[2]) =>
      api.updateTask(workspaceId!, id!, body),
    onSuccess: async (next) => {
      setEditing(false);
      await settle(next);
    },
  });

  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const t = task.data?.task;
  const actions = t ? orderedActions(t.availableActions) : [];
  const due = t ? dueLabel(t, new Date()) : null;
  const logged = t ? timeLabel(t) : null;
  const tracking = ws?.workspace.timeTracking ?? false;
  // "Sprint 4" when the task is in a sprint of a team that still uses Sprints (Pro).
  const sprintsOn =
    ws?.workspace.plan.features.sprints === true &&
    ws.teams.find((team) => team.id === t?.teamId)?.sprintsEnabled === true;
  const sprints = useQuery({
    queryKey: ["sprints", workspaceId, t?.teamId],
    queryFn: () => api.sprints(workspaceId!, t!.teamId),
    enabled: workspaceId !== undefined && t?.sprintId != null && sprintsOn,
  });
  const sprint = sprints.data?.sprints.find((s) => s.id === t?.sprintId);

  return (
    <Screen
      header={
        <GradientHeader>
          <BackLink onPress={back} />
          <AppText color={colors.onGradient}>{t ? `#${t.number}` : ""}</AppText>
          <AppText variant="h1" color={colors.onGradient} accessibilityRole="header">
            {t?.title ?? ""}
          </AppText>
        </GradientHeader>
      }
    >
      <ErrorText message={errorMessage(task.error)} />
      {t && (
        <>
          <Card style={{ gap: spacing.sm }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
              <Chip label={TASK_STATUS_LABELS[t.status].toUpperCase()} />
              {t.overdue && <Chip label="OVERDUE" color={colors.danger} />}
              {sprint && <Chip label={`SPRINT ${sprint.number}`} color={colors.info} />}
            </View>
            {t.carriedOverFrom !== null && sprintsOn && (
              <AppText
                color={colors.textMuted}
              >{`Carried over from Sprint ${t.carriedOverFrom}`}</AppText>
            )}
            <AppText>
              {t.assigneeIds.length === 0
                ? "Up for grabs: start it and it's yours."
                : `On it: ${t.assigneeIds.map((a) => nameOf(ws, a)).join(", ")}`}
            </AppText>
            {t.reviewerId && (
              <AppText color={colors.textMuted}>{`Reviewer: ${nameOf(ws, t.reviewerId)}`}</AppText>
            )}
            {due && <AppText color={t.overdue ? colors.danger : colors.textMuted}>{due}</AppText>}
            {logged && <AppText color={colors.textMuted}>{logged}</AppText>}
            {t.description !== "" && <AppText>{t.description}</AppText>}
          </Card>

          {actions.length > 0 && (
            <Card style={{ gap: spacing.md }}>
              {actions.includes("sendBack") && (
                <TextField
                  label="Note (needed to send it back)"
                  value={note}
                  onChangeText={setNote}
                  multiline
                />
              )}
              <ErrorText message={errorMessage(act.error)} />
              {actions.map((action, i) => (
                <Button
                  key={action}
                  title={ACTION_LABELS[action]}
                  variant={i === 0 ? "primary" : action === "cancel" ? "danger" : "secondary"}
                  onPress={() => act.mutate(action)}
                  loading={act.isPending && act.variables === action}
                  disabled={action === "sendBack" && note.trim() === ""}
                />
              ))}
            </Card>
          )}

          {t.checklist.length > 0 && (
            <Section title="Checklist">
              <Card style={{ gap: spacing.sm }}>
                {t.checklist.map((item, i) => (
                  <Checkbox
                    key={`${i}-${item.text}`}
                    checked={item.done}
                    label={item.text}
                    onToggle={() => tick.mutate(i)}
                  />
                ))}
                <ErrorText message={errorMessage(tick.error)} />
              </Card>
            </Section>
          )}

          {tracking && (
            <Section title="Time" hint="Only you see your entries; everyone sees the task's total.">
              <Card style={{ gap: spacing.md }}>
                {task.data!.timeEntries.map((e) => (
                  <AppText key={e.id} color={colors.textMuted}>
                    {`${e.loggedOn}: ${formatMinutes(e.minutes)}${e.note ? ` (${e.note})` : ""}`}
                  </AppText>
                ))}
                <TextField
                  label="Add time (like 1h 30m)"
                  value={time}
                  onChangeText={setTime}
                  onSubmitEditing={() => minutes && logTime.mutate()}
                />
                <ErrorText message={errorMessage(logTime.error)} />
                <Button
                  title="Log time"
                  variant="secondary"
                  onPress={() => logTime.mutate()}
                  loading={logTime.isPending}
                  disabled={minutes === null}
                />
              </Card>
            </Section>
          )}

          <Section title={`Conversation · ${task.data!.comments.length}`}>
            {task.data!.comments.map((c) => (
              <Card key={c.id} style={{ gap: spacing.xs }}>
                <AppText variant="caption" color={colors.textMuted}>
                  {`${nameOf(ws, c.authorId)} · ${new Date(c.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`}
                </AppText>
                <AppText>{c.body}</AppText>
              </Card>
            ))}
            <Card style={{ gap: spacing.md }}>
              <TextField
                label="Add a comment"
                value={comment}
                onChangeText={setComment}
                multiline
              />
              <ErrorText message={errorMessage(addComment.error)} />
              <Button
                title="Comment"
                variant="secondary"
                onPress={() => addComment.mutate()}
                loading={addComment.isPending}
                disabled={comment.trim() === ""}
              />
            </Card>
          </Section>

          <Section title="Edit">
            {editing ? (
              <Card style={{ gap: spacing.lg }}>
                <TaskForm values={values} onChange={setValues} detail={ws} />
                <ErrorText message={formError ?? errorMessage(save.error)} />
                <Button
                  title="Save changes"
                  onPress={() => {
                    const result = toBody(values, t.checklist);
                    if ("error" in result) return setFormError(result.error);
                    setFormError(null);
                    save.mutate(result.body);
                  }}
                  loading={save.isPending}
                />
                <Button title="Cancel" variant="ghost" onPress={() => setEditing(false)} />
              </Card>
            ) : (
              <Button
                title="Edit task"
                variant="secondary"
                onPress={() => {
                  setValues(initialValues(ws, t));
                  setEditing(true);
                }}
              />
            )}
          </Section>

          <Section title="History">
            <Card style={{ gap: spacing.xs }}>
              {task.data!.events.map((e) => (
                <AppText key={e.id} variant="caption" color={colors.textMuted}>
                  {`${new Date(e.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}: ${nameOf(ws, e.actorId)} ${EVENT_WORDS[e.action] ?? e.action}${e.note ? ` ("${e.note}")` : ""}`}
                </AppText>
              ))}
            </Card>
          </Section>
        </>
      )}
    </Screen>
  );
}
