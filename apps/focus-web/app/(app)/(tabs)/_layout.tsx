/** Tabs: Today (every goal's steps), Goals, and Me. */
import { useQuery } from "@tanstack/react-query";
import { ChoresIcon, MeIcon, TodayIcon } from "@trevana/ui";
import { Tabs } from "expo-router";
import { useApi } from "../../../src/state/AppProvider";
import { colors, typography } from "../../../src/theme";

export default function TabsLayout() {
  const api = useApi();
  // Steps left today, as the Today badge.
  const left = useQuery({
    queryKey: ["today", "now"],
    queryFn: () => api.today(),
    refetchInterval: 60_000,
    select: (t) => t.goals.reduce((n, g) => n + g.items.filter((i) => !i.done).length, 0),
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
          tabBarBadge: left.data ? left.data : undefined,
        }}
      />
      <Tabs.Screen
        name="goals"
        options={{ title: "Goals", tabBarIcon: ({ color }) => <ChoresIcon color={color} /> }}
      />
      <Tabs.Screen
        name="me"
        options={{ title: "Me", tabBarIcon: ({ color }) => <MeIcon color={color} /> }}
      />
    </Tabs>
  );
}
