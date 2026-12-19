/**
 * Today: my work by when it's due, what's waiting for my review, and
 * unassigned work in my teams I could take. A brand-new workspace (no tasks
 * at all) gets a Getting started card instead of an empty "All clear".
 */
import { useQuery } from "@tanstack/react-query";
import type { Task } from "@trevana/team-contracts";
import { canManage } from "@trevana/team-domain";
import {
  AppText,
  Button,
  Card,
  ErrorText,
  GradientHeader,
  Screen,
  Section,
  errorMessage,
} from "@trevana/ui";
import { useRouter } from "expo-router";
import { RefreshControl, View } from "react-native";
import { TaskCard } from "../../../src/features/TaskCard";
import { useApi, useSession, useWorkspace } from "../../../src/state/AppProvider";
import { colors, spacing } from "../../../src/theme";

export default function TodayScreen() {
  const api = useApi();
  const router = useRouter();
  const { session } = useSession();
  const { workspaceId, detail, role } = useWorkspace();
  const today = useQuery({
    queryKey: ["today", workspaceId],
    queryFn: () => api.today(workspaceId!),
    enabled: workspaceId !== undefined,
  });
  const t = today.data;
  const sections: { title: string; hint?: string; tasks: Task[] }[] = t
    ? [
        { title: "Overdue", tasks: t.overdue },
        { title: "Due today", tasks: t.dueToday },
        { title: "Waiting for your review", tasks: t.toReview },
        { title: "Coming up", tasks: t.upcoming },
        {
          title: "Up for grabs",
          hint: "Unassigned work in your teams. Start one and it's yours.",
          tasks: t.upForGrabs,
        },
      ]
    : [];
  const empty = t !== undefined && sections.every((s) => s.tasks.length === 0);
  // Only when Today is empty: is the whole workspace new (no tasks at all, even done ones)?
  const anyTasks = useQuery({
    queryKey: ["tasks", workspaceId, "any"],
    queryFn: () => api.tasks(workspaceId!, { includeClosed: "true" }),
    enabled: workspaceId !== undefined && empty,
    select: (list) => list.tasks.length > 0,
  });
  const brandNew = empty && anyTasks.data === false;
  const manager = role !== undefined && canManage(role);
  const date = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <Screen
      refreshControl={
        <RefreshControl refreshing={today.isRefetching} onRefresh={() => void today.refetch()} />
      }
      header={
        <GradientHeader>
          <AppText variant="h1" color={colors.onGradient} accessibilityRole="header">
            {`Hi ${session?.user.displayName.split(" ")[0] ?? ""}!`}
          </AppText>
          <AppText color={colors.onGradient}>
            {`${date} · ${detail.data?.workspace.name ?? ""}`}
          </AppText>
        </GradientHeader>
      }
    >
      <Button title="New task" onPress={() => router.push("/task/new")} />
      <ErrorText message={errorMessage(today.error)} />
      {brandNew && (
        <GettingStarted
          manager={manager}
          sprints={detail.data?.workspace.plan.features.sprints === true}
          onTask={() => router.push("/task/new")}
          onInvite={() => router.push("/people")}
          onSprints={() => router.push("/settings")}
        />
      )}
      {empty && anyTasks.data === true && (
        <View style={{ gap: spacing.sm, alignItems: "center", paddingVertical: spacing.xl }}>
          <AppText variant="h2">All clear</AppText>
          <AppText color={colors.textMuted}>
            Nothing is due, and nothing is waiting for you. Nice work.
          </AppText>
        </View>
      )}
      {sections
        .filter((s) => s.tasks.length > 0)
        .map((s) => (
          <Section
            key={s.title}
            title={`${s.title} · ${s.tasks.length}`}
            {...(s.hint && { hint: s.hint })}
          >
            {s.tasks.map((task) => (
              <TaskCard key={task.id} task={task} detail={detail.data} />
            ))}
          </Section>
        ))}
    </Screen>
  );
}

/** A new workspace's first steps, instead of praising an empty list. */
function GettingStarted({
  manager,
  sprints,
  onTask,
  onInvite,
  onSprints,
}: {
  manager: boolean;
  sprints: boolean;
  onTask: () => void;
  onInvite: () => void;
  onSprints: () => void;
}) {
  const step = (n: number, title: string, body: string) => (
    <View style={{ flexDirection: "row", gap: spacing.md }}>
      <AppText variant="h2" color={colors.primary}>{`${n}`}</AppText>
      <View style={{ flex: 1, gap: spacing.xxs }}>
        <AppText variant="bodyStrong">{title}</AppText>
        <AppText color={colors.textMuted}>{body}</AppText>
      </View>
    </View>
  );
  let n = 1;
  return (
    <Card style={{ gap: spacing.lg }}>
      <AppText variant="h2" accessibilityRole="header">
        Getting started
      </AppText>
      {step(
        n++,
        "Create your first task",
        "Give it a due date, an owner, and a reviewer if it needs one.",
      )}
      <Button title="Create a task" variant="secondary" onPress={onTask} />
      {manager && (
        <>
          {step(
            n++,
            "Invite your team",
            "Each person gets their own Today, and the board fills in.",
          )}
          <Button title="Invite people" variant="secondary" onPress={onInvite} />
        </>
      )}
      {manager && sprints && (
        <>
          {step(
            n,
            "Working in sprints?",
            "Turn on Sprints for a team: a ranked backlog, a capacity bar, and a burndown.",
          )}
          <Button title="Turn on Sprints" variant="ghost" onPress={onSprints} />
        </>
      )}
    </Card>
  );
}
