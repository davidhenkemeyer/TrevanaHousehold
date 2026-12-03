/**
 * Today: my work by when it's due, what's waiting for my review, and
 * unassigned work in my teams I could take.
 */
import { useQuery } from "@tanstack/react-query";
import type { Task } from "@trevana/team-contracts";
import {
  AppText,
  Button,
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
  const { workspaceId, detail } = useWorkspace();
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
      {empty && (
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
