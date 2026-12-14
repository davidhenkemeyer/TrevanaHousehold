/**
 * Where the daily email's "Turn it off" link lands: /unsubscribe?token=...
 * Turns the Focus daily email off for that person (no sign-in needed; the
 * token is signed by the server and can only do this) and says how to turn it
 * back on.
 */
import { useMutation } from "@tanstack/react-query";
import { AppText, BrandHeader, Card, Screen, errorMessage } from "@trevana/ui";
import { Link, useLocalSearchParams } from "expo-router";
import { useEffect, useRef } from "react";
import { ActivityIndicator, View } from "react-native";
import { useApi } from "../src/state/AppProvider";
import { colors, spacing } from "../src/theme";

export default function Unsubscribe() {
  const api = useApi();
  const { token } = useLocalSearchParams<{ token?: string }>();
  const unsubscribe = useMutation({ mutationFn: (value: string) => api.unsubscribe(value) });
  const tried = useRef(false);

  useEffect(() => {
    if (tried.current || typeof token !== "string") return;
    tried.current = true;
    unsubscribe.mutate(token);
  }, [token, unsubscribe]);

  return (
    <Screen header={<BrandHeader subtitle="Uninterrupted Flow, Continuous Growth." />}>
      <Card style={{ gap: spacing.md }}>
        {unsubscribe.isSuccess ? (
          <>
            <AppText variant="h2" accessibilityRole="header">
              Daily email turned off
            </AppText>
            <AppText color={colors.textMuted}>
              Trevana Focus won't send you the daily email anymore. Your goals are all still in the
              app. To turn it back on, open Me.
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
              You can turn the email off in the app, under Me.
            </AppText>
          </>
        ) : (
          <View style={{ alignItems: "center", gap: spacing.md }}>
            <ActivityIndicator color={colors.primary} />
            <AppText color={colors.textMuted}>Turning the email off…</AppText>
          </View>
        )}
        <Link href="/">
          <AppText variant="bodyStrong" color={colors.primary}>
            Open Trevana Focus
          </AppText>
        </Link>
      </Card>
    </Screen>
  );
}
