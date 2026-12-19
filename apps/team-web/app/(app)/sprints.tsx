/**
 * A team's sprints and backlog (the Sprints layer, Pro): the running sprint
 * with its capacity bar and burndown, the next planned sprint, the ranked
 * backlog, and the team's velocity. Managers plan, start, and finish; the
 * API enforces that. Backlog order is set with buttons (Move up, Move down,
 * To top), so it works with a mouse, a keyboard, or a screen reader.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { SprintDetail, Task } from "@trevana/team-contracts";
import { MAX_SPRINT_WEEKS, MIN_SPRINT_WEEKS, canManage, formatMinutes } from "@trevana/team-domain";
import {
  AppText,
  BackLink,
  Button,
  Card,
  ChoiceChips,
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
import { BurndownChart, CapacityBar, ProNote } from "../../src/features/SprintBits";
import { TaskCard } from "../../src/features/TaskCard";
import {
  FIT_LABELS,
  capacityPercent,
  capacityText,
  sortSprints,
  sprintDates,
  sprintTitle,
  velocityText,
} from "../../src/features/sprints";
import { useApi, useWorkspace } from "../../src/state/AppProvider";
import { colors, spacing } from "../../src/theme";

const WEEK_OPTIONS = Array.from({ length: MAX_SPRINT_WEEKS - MIN_SPRINT_WEEKS + 1 }, (_, i) => {
  const weeks = MIN_SPRINT_WEEKS + i;
  return { value: weeks, label: weeks === 1 ? "1 week" : `${weeks} weeks` };
});

export default function Sprints() {
  const api = useApi();
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ teamId?: string }>();
  const { workspaceId, detail, role } = useWorkspace();
  const teams = detail.data?.teams ?? [];
  const team = teams.find((t) => t.id === params.teamId) ?? teams.find((t) => t.sprintsEnabled);
  const teamId = team?.id;
  const manager = role !== undefined && canManage(role);
  const pro = detail.data?.workspace.plan.features.sprints === true;
  const on = pro && team?.sprintsEnabled === true;

  const list = useQuery({
    queryKey: ["sprints", workspaceId, teamId],
    queryFn: () => api.sprints(workspaceId!, teamId!),
    enabled: workspaceId !== undefined && teamId !== undefined && on,
  });
  const { active, planned, finished } = sortSprints(list.data?.sprints ?? []);
  const next = planned[0] ?? null;
  const activeDetail = useQuery({
    queryKey: ["sprint", workspaceId, active?.id],
    queryFn: () => api.sprint(workspaceId!, teamId!, active!.id),
    enabled: active !== null && on,
  });
  const nextDetail = useQuery({
    queryKey: ["sprint", workspaceId, next?.id],
    queryFn: () => api.sprint(workspaceId!, teamId!, next!.id),
    enabled: next !== null && on,
  });
  const backlog = useQuery({
    queryKey: ["backlog", workspaceId, teamId],
    queryFn: () => api.backlog(workspaceId!, teamId!),
    enabled: workspaceId !== undefined && teamId !== undefined && on,
  });

  const refresh = () =>
    Promise.all(
      ["sprints", "sprint", "backlog", "tasks", "task"].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] }),
      ),
    );
  const run = useMutation({
    mutationFn: (step: () => Promise<unknown>) => step(),
    onSuccess: () => void refresh(),
  });
  const go = (step: () => Promise<unknown>) => run.mutate(step);

  // Planning goes into the next planned sprint, or the running one if there's none.
  const target = next ?? active;
  const [weeks, setWeeks] = useState(2);
  const [goal, setGoal] = useState("");
  const [confirmFinish, setConfirmFinish] = useState(false);
  const velocity = list.data ? velocityText(list.data) : null;
  const backlogTasks = backlog.data?.tasks ?? [];

  return (
    <Screen
      header={
        <GradientHeader>
          <BackLink onPress={() => router.back()} />
          <AppText variant="h1" color={colors.onGradient} accessibilityRole="header">
            Backlog & sprints
          </AppText>
          <AppText color={colors.onGradient}>{team?.name ?? ""}</AppText>
        </GradientHeader>
      }
    >
      {!pro && <ProNote feature="Sprints" />}
      {pro && team && !team.sprintsEnabled && (
        <Card>
          <AppText>
            {manager
              ? "Sprints are off for this team. Turn them on in Settings."
              : "Sprints are off for this team. A manager can turn them on in Settings."}
          </AppText>
        </Card>
      )}
      {teams.filter((t) => t.sprintsEnabled).length > 1 && teamId && (
        <ChoiceChips
          options={teams
            .filter((t) => t.sprintsEnabled)
            .map((t) => ({ value: t.id, label: t.name }))}
          value={teamId}
          onChange={(id) => router.setParams({ teamId: id })}
        />
      )}
      <ErrorText message={errorMessage(run.error ?? list.error ?? backlog.error)} />

      {on && active && activeDetail.data && (
        <SprintCard
          title="This sprint"
          detail={activeDetail.data}
          manager={manager}
          onRemove={(taskId) =>
            go(() => api.sprintTasks(workspaceId!, teamId!, active.id, { remove: [taskId] }))
          }
          footer={
            manager &&
            (confirmFinish ? (
              <View style={{ gap: spacing.sm }}>
                <AppText>
                  {`Finish Sprint ${active.number}? Anything not done moves to the next sprint, with a note.`}
                </AppText>
                <Button
                  title="Finish sprint"
                  loading={run.isPending}
                  onPress={() => {
                    setConfirmFinish(false);
                    go(() => api.finishSprint(workspaceId!, teamId!, active.id));
                  }}
                />
                <Button title="Not yet" variant="ghost" onPress={() => setConfirmFinish(false)} />
              </View>
            ) : (
              <Button
                title="Finish sprint"
                variant={active.ended ? "primary" : "secondary"}
                onPress={() => setConfirmFinish(true)}
              />
            ))
          }
        />
      )}

      {on && next && nextDetail.data && (
        <SprintCard
          title="Next sprint"
          detail={nextDetail.data}
          manager={manager}
          onRemove={(taskId) =>
            go(() => api.sprintTasks(workspaceId!, teamId!, next.id, { remove: [taskId] }))
          }
          footer={
            manager && (
              <Button
                title="Start sprint"
                disabled={active !== null}
                loading={run.isPending}
                onPress={() => go(() => api.startSprint(workspaceId!, teamId!, next.id))}
              />
            )
          }
          note={active ? "It can start once the running sprint is finished." : undefined}
        />
      )}

      {on && manager && !next && (
        <Section
          title="Plan a sprint"
          hint="Pick a length and a goal, then add tasks from the backlog."
        >
          <ChoiceChips options={WEEK_OPTIONS} value={weeks} onChange={setWeeks} />
          <TextField label="Goal (optional)" value={goal} onChangeText={setGoal} />
          <Button
            title="Plan the sprint"
            loading={run.isPending}
            onPress={() =>
              go(async () => {
                await api.createSprint(workspaceId!, teamId!, {
                  weeks,
                  ...(goal.trim() && { goal: goal.trim() }),
                });
                setGoal("");
              })
            }
          />
        </Section>
      )}

      {on && (
        <Section
          title={`Backlog · ${backlogTasks.length}`}
          hint="Open tasks not in a sprint, most important first."
        >
          {backlogTasks.length === 0 && (
            <AppText color={colors.textMuted}>Nothing waiting. New tasks land here.</AppText>
          )}
          {backlogTasks.map((task, i) => (
            <BacklogRow
              key={task.id}
              task={task}
              manager={manager}
              addLabel={target ? `Add to Sprint ${target.number}` : null}
              onAdd={() =>
                target &&
                go(() => api.sprintTasks(workspaceId!, teamId!, target.id, { add: [task.id] }))
              }
              onMove={(where) => {
                const before =
                  where === "top"
                    ? backlogTasks[0]?.id
                    : where === "up"
                      ? backlogTasks[i - 1]?.id
                      : backlogTasks[i + 2]?.id;
                go(() =>
                  api.moveInBacklog(workspaceId!, teamId!, {
                    taskId: task.id,
                    ...(before && { beforeTaskId: before }),
                  }),
                );
              }}
              first={i === 0}
              last={i === backlogTasks.length - 1}
            />
          ))}
        </Section>
      )}

      {on && finished.length > 0 && (
        <Section title="Finished sprints" {...(velocity && { hint: velocity })}>
          {finished.map((s) => (
            <View key={s.id} style={{ gap: spacing.xxs }}>
              <AppText variant="bodyStrong">{sprintTitle(s)}</AppText>
              <AppText variant="caption" color={colors.textMuted}>
                {`${sprintDates(s)} · ${formatMinutes(s.completedMinutes ?? 0)} finished`}
              </AppText>
            </View>
          ))}
        </Section>
      )}
    </Screen>
  );
}

function SprintCard({
  title,
  detail,
  manager,
  onRemove,
  footer,
  note,
}: {
  title: string;
  detail: SprintDetail;
  manager: boolean;
  onRemove: (taskId: string) => void;
  footer?: React.ReactNode;
  note?: string | undefined;
}) {
  const { detail: workspace } = useWorkspace();
  const s = detail.sprint;
  return (
    <Section title={title} hint={`${sprintTitle(s)} · ${sprintDates(s)}`}>
      {s.ended && (
        <AppText color={colors.attention}>
          {`This sprint ended ${sprintDates(s).split(" – ")[1]}. Finish it to carry the rest over.`}
        </AppText>
      )}
      <View style={{ gap: spacing.xs }}>
        <CapacityBar percent={capacityPercent(s)} over={s.fit === "OVER"} label={capacityText(s)} />
        <AppText variant="caption" color={colors.textMuted}>
          {`${capacityText(s)} · ${FIT_LABELS[s.fit]}`}
        </AppText>
      </View>
      {s.status === "ACTIVE" && <BurndownChart points={detail.burndown} />}
      {detail.tasks.length === 0 && (
        <AppText color={colors.textMuted}>No tasks yet. Add some from the backlog below.</AppText>
      )}
      {detail.tasks.map((task) => (
        <View key={task.id} style={{ gap: spacing.xs }}>
          <TaskCard task={task} detail={workspace.data} showStatus />
          {manager && task.status !== "DONE" && (
            <Button
              title="Take out of the sprint"
              variant="ghost"
              onPress={() => onRemove(task.id)}
              accessibilityLabel={`Take task ${task.number} out of the sprint`}
            />
          )}
        </View>
      ))}
      {note && (
        <AppText variant="caption" color={colors.textMuted}>
          {note}
        </AppText>
      )}
      {footer}
    </Section>
  );
}

function BacklogRow({
  task,
  manager,
  addLabel,
  onAdd,
  onMove,
  first,
  last,
}: {
  task: Task;
  manager: boolean;
  addLabel: string | null;
  onAdd: () => void;
  onMove: (where: "top" | "up" | "down") => void;
  first: boolean;
  last: boolean;
}) {
  const { detail } = useWorkspace();
  return (
    <View style={{ gap: spacing.xs }}>
      <TaskCard task={task} detail={detail.data} />
      {manager && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }}>
          {addLabel && (
            <Button
              title={addLabel}
              variant="secondary"
              onPress={onAdd}
              accessibilityLabel={`${addLabel}: task ${task.number}`}
            />
          )}
          {!first && (
            <Button
              title="Move up"
              variant="ghost"
              onPress={() => onMove("up")}
              accessibilityLabel={`Move task ${task.number} up`}
            />
          )}
          {!last && (
            <Button
              title="Move down"
              variant="ghost"
              onPress={() => onMove("down")}
              accessibilityLabel={`Move task ${task.number} down`}
            />
          )}
          {!first && (
            <Button
              title="To top"
              variant="ghost"
              onPress={() => onMove("top")}
              accessibilityLabel={`Move task ${task.number} to the top`}
            />
          )}
        </View>
      )}
    </View>
  );
}
