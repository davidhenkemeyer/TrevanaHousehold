/**
 * Where an email's "Turn them off" link lands: /unsubscribe?token=...
 * Turns emails off for that person (no sign-in needed; the token is signed by
 * the server and can only do this) and says how to turn them back on.
 */
import { useMutation } from "@tanstack/react-query";
import { Link, useLocalSearchParams } from "expo-router";
import { useEffect, useRef } from "react";
import { ActivityIndicator, View } from "react-native";
import { BrandHeader } from "../src/components/brand";
import { Screen, errorMessage } from "../src/components/Screen";
import { AppText, Card } from "../src/components/ui";
import { useApi } from "../src/state/AppProvider";
import { colors, spacing } from "../src/theme";

export default function Unsubscribe() {
  const api = useApi();
  const { token } = useLocalSearchParams<{ token?: string }>();
  const unsubscribe = useMutation({ mutationFn: (value: string) => api.unsubscribeEmail(value) });
  const tried = useRef(false);

  useEffect(() => {
    if (tried.current || typeof token !== "string") return;
    tried.current = true;
    unsubscribe.mutate(token);
  }, [token, unsubscribe]);

  return (
    <Screen header={<BrandHeader subtitle="Building Habits, Together." />}>
      <Card style={{ gap: spacing.md }}>
        {unsubscribe.isSuccess ? (
          <>
            <AppText variant="h2" accessibilityRole="header">
              Emails turned off
            </AppText>
            <AppText color={colors.textMuted}>
              Trevana won't email you daily summaries or alerts anymore. Everything is still in the
              app. To turn them back on, open Me, then Notifications.
            </AppText>
          </>
        ) : unsubscribe.isError || typeof token !== "string" ? (
          <>
            <AppText variant="h2" accessibilityRole="header">
              This link didn't work
            </AppText>
            <AppText color={colors.textMuted}>
              {typeof token === "string"
                ? errorMessage(unsubscribe.error)
                : "The link is missing its code."}{" "}
              You can turn emails off in the app: Me, then Notifications.
            </AppText>
          </>
        ) : (
          <View style={{ alignItems: "center", gap: spacing.md }}>
            <ActivityIndicator color={colors.primary} />
            <AppText color={colors.textMuted}>Turning emails off…</AppText>
          </View>
        )}
        <Link href="/">
          <AppText variant="bodyStrong" color={colors.primary}>
            Open Trevana
          </AppText>
        </Link>
      </Card>
    </Screen>
  );
}
