/** Tabs: Today (my work), Board (a team's tasks), Workload, People, and Settings. */
import { useQuery } from "@tanstack/react-query";
import { ChoresIcon, FamilyIcon, MeIcon, TodayIcon, WorkloadIcon } from "@trevana/ui";
import { Tabs } from "expo-router";
import { useApi, useWorkspace } from "../../../src/state/AppProvider";
import { colors, typography } from "../../../src/theme";

export default function TabsLayout() {
  const api = useApi();
  const { workspaceId } = useWorkspace();
  // Work waiting for me (overdue and to review), as the Today badge.
  const waiting = useQuery({
    queryKey: ["today", workspaceId],
    queryFn: () => api.today(workspaceId!),
    enabled: workspaceId !== undefined,
    refetchInterval: 60_000,
    select: (t) => t.overdue.length + t.toReview.length,
  });
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: {
          fontFamily: typography.caption.fontFamily,
          fontSize: 12,
          lineHeight: 16,
          paddingBottom: 3,
          overflow: "visible",
        },
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          height: 68,
          paddingTop: 6,
          paddingBottom: 10,
        },
        tabBarBadgeStyle: { backgroundColor: colors.attention, color: colors.onPrimary },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Today",
          tabBarIcon: ({ color }) => <TodayIcon color={color} />,
          tabBarBadge: waiting.data ? waiting.data : undefined,
        }}
      />
      <Tabs.Screen
        name="board"
        options={{ title: "Board", tabBarIcon: ({ color }) => <ChoresIcon color={color} /> }}
      />
      <Tabs.Screen
        name="workload"
        options={{ title: "Workload", tabBarIcon: ({ color }) => <WorkloadIcon color={color} /> }}
      />
      <Tabs.Screen
        name="people"
        options={{ title: "People", tabBarIcon: ({ color }) => <FamilyIcon color={color} /> }}
      />
      <Tabs.Screen
        name="settings"
        options={{ title: "Settings", tabBarIcon: ({ color }) => <MeIcon color={color} /> }}
      />
    </Tabs>
  );
}
