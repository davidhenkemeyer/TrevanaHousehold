/**
 * Workload (Pro): each person's planned hours against their capacity, week
 * by week, plus time off. It's for planning, never performance: people are
 * listed in the workspace's order, nobody is ranked or scored. Overload
 * shows in the attention color. Anyone adds their own time off; a manager
 * can add it for anyone (the API enforces that).
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Workload as WorkloadDto } from "@trevana/team-contracts";
import { canManage, formatMinutes } from "@trevana/team-domain";
import {
  AppText,
  Button,
  Card,
  ChoiceChips,
  ErrorText,
  GradientHeader,
  Screen,
  Section,
  Sheet,
  TextField,
  errorMessage,
} from "@trevana/ui";
import { useState } from "react";
import { RefreshControl, View } from "react-native";
import { CapacityBar, ProNote } from "../../../src/features/SprintBits";
import { nameOf } from "../../../src/features/tasks";
import {
  awayText,
  cellPercent,
  cellText,
  localDay,
  parseDay,
  timeOffText,
  weekLabel,
} from "../../../src/features/workload";
import { useApi, useWorkspace } from "../../../src/state/AppProvider";
import { colors, spacing } from "../../../src/theme";

const ALL = "all";

export default function Workload() {
  const api = useApi();
  const queryClient = useQueryClient();
  const { workspaceId, detail, role, memberId } = useWorkspace();
  const ws = detail.data;
  const pro = ws?.workspace.plan.features.workload === true;
  const manager = role !== undefined && canManage(role);
  const teams = ws?.teams ?? [];
  const [teamId, setTeamId] = useState<string>(ALL);

  const workload = useQuery({
    queryKey: ["workload", workspaceId, teamId],
    queryFn: () => api.workload(workspaceId!, teamId === ALL ? {} : { teamId }),
    enabled: workspaceId !== undefined && pro,
  });
  const timeOff = useQuery({
    queryKey: ["timeOff", workspaceId],
    queryFn: () => api.timeOff(workspaceId!),
    enabled: workspaceId !== undefined && pro,
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["workload"] });
    await queryClient.invalidateQueries({ queryKey: ["timeOff"] });
  };
  const remove = useMutation({
    mutationFn: (id: string) => api.removeTimeOff(workspaceId!, id),
    onSuccess: refresh,
  });

  const [adding, setAdding] = useState(false);

  return (
    <Screen
      refreshControl={
        <RefreshControl
          refreshing={workload.isRefetching}
          onRefresh={() => void workload.refetch()}
        />
      }
      header={
        <GradientHeader>
          <AppText variant="h1" color={colors.onGradient} accessibilityRole="header">
            Workload
          </AppText>
          <AppText color={colors.onGradient}>Planned hours against each person's time.</AppText>
        </GradientHeader>
      }
    >
      {ws && !pro && <ProNote feature="The workload view" />}
      {pro && (
        <>
          {teams.length > 1 && (
            <ChoiceChips
              options={[
                { value: ALL, label: "Everyone" },
                ...teams.map((t) => ({ value: t.id, label: t.name })),
              ]}
              value={teamId}
              onChange={setTeamId}
            />
          )}
          <ErrorText message={errorMessage(workload.error ?? timeOff.error ?? remove.error)} />
          {workload.data && <WorkloadRows data={workload.data} />}
          <AppText variant="caption" color={colors.textMuted}>
            Each open task's remaining estimate, split between its assignees, in the week it's due.
            Undated work in a running sprint is spread over the sprint.
          </AppText>

          <Section title="Time off" hint="Only the dates are kept. It shows as Away.">
            {(timeOff.data?.timeOff ?? []).length === 0 && (
              <AppText color={colors.textMuted}>No one is away soon.</AppText>
            )}
            {(timeOff.data?.timeOff ?? []).map((entry) => (
              <View
                key={entry.id}
                style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}
              >
                <View style={{ flex: 1 }}>
                  <AppText variant="bodyStrong">{nameOf(ws, entry.memberId)}</AppText>
                  <AppText variant="caption" color={colors.textMuted}>
                    {timeOffText(entry)}
                  </AppText>
                </View>
                {(manager || entry.memberId === memberId) && (
                  <Button
                    title="Remove"
                    variant="ghost"
                    onPress={() => remove.mutate(entry.id)}
                    accessibilityLabel={`Remove time off for ${nameOf(ws, entry.memberId)}, ${timeOffText(entry)}`}
                  />
                )}
              </View>
            ))}
            <Button title="Add time off" variant="secondary" onPress={() => setAdding(true)} />
          </Section>
        </>
      )}
      {adding && memberId && (
        <AddTimeOff
          manager={manager}
          me={memberId}
          onClose={() => setAdding(false)}
          onAdded={async () => {
            setAdding(false);
            await refresh();
          }}
        />
      )}
    </Screen>
  );
}

function WorkloadRows({ data }: { data: WorkloadDto }) {
  const { detail } = useWorkspace();
  if (data.people.length === 0) {
    return (
      <Card>
        <AppText color={colors.textMuted}>No one here yet.</AppText>
      </Card>
    );
  }
  return (
    <>
      {data.people.map((person) => {
        const name = nameOf(detail.data, person.memberId);
        return (
          <Card key={person.memberId} style={{ gap: spacing.md }}>
            <AppText variant="h2" accessibilityRole="header">
              {name}
            </AppText>
            {person.weeks.map((cell, i) => {
              const week = data.weeks[i];
              if (!week) return null;
              const label = weekLabel(i, week.start);
              const away = awayText(cell);
              return (
                <View key={week.start} style={{ gap: spacing.xxs }}>
                  <View
                    style={{
                      flexDirection: "row",
                      justifyContent: "space-between",
                      gap: spacing.sm,
                    }}
                  >
                    <AppText variant="caption" color={colors.textMuted}>
                      {away ? `${label} · ${away}` : label}
                    </AppText>
                    <AppText
                      variant="caption"
                      color={cell.overloaded ? colors.attention : colors.textMuted}
                    >
                      {cell.overloaded ? `${cellText(cell)} · over` : cellText(cell)}
                    </AppText>
                  </View>
                  <CapacityBar
                    percent={cellPercent(cell)}
                    over={cell.overloaded}
                    label={`${name}, ${label}: ${cellText(cell)}${cell.overloaded ? ", more than there's time for" : ""}`}
                  />
                </View>
              );
            })}
            {person.unscheduledMinutes > 0 && (
              <AppText variant="caption" color={colors.textMuted}>
                {`Plus ${formatMinutes(person.unscheduledMinutes)} with no due date`}
              </AppText>
            )}
          </Card>
        );
      })}
    </>
  );
}

function AddTimeOff({
  manager,
  me,
  onClose,
  onAdded,
}: {
  manager: boolean;
  me: string;
  onClose: () => void;
  onAdded: () => Promise<void>;
}) {
  const api = useApi();
  const { workspaceId, detail } = useWorkspace();
  const members = detail.data?.members ?? [];
  const today = localDay(new Date());
  const [who, setWho] = useState(me);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const start = parseDay(from);
  const end = parseDay(to);
  const problem =
    start === null || end === null
      ? "Use dates like 2027-01-15."
      : end < start
        ? "The last day can't be before the first."
        : null;
  const add = useMutation({
    mutationFn: () =>
      api.addTimeOff(workspaceId!, { memberId: who, startDate: start!, endDate: end! }),
    onSuccess: onAdded,
  });
  return (
    <Sheet visible onClose={onClose}>
      <AppText variant="h2" accessibilityRole="header">
        Add time off
      </AppText>
      {manager && members.length > 1 && (
        <ChoiceChips
          options={members.map((m) => ({ value: m.id, label: m.displayName }))}
          value={who}
          onChange={setWho}
        />
      )}
      <TextField label="First day (YYYY-MM-DD)" value={from} onChangeText={setFrom} />
      <TextField label="Last day (YYYY-MM-DD)" value={to} onChangeText={setTo} />
      <AppText variant="caption" color={colors.textMuted}>
        Only the dates are kept. Everyone in the workspace sees it as Away.
      </AppText>
      <ErrorText message={problem ?? errorMessage(add.error)} />
      <Button
        title="Add time off"
        disabled={problem !== null}
        loading={add.isPending}
        onPress={() => add.mutate()}
      />
      <Button title="Cancel" variant="ghost" onPress={onClose} />
    </Sheet>
  );
}
