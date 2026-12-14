/**
 * Where Trevana Focus's one-tap links land: https://focus.trevana.app/go/<token>
 * (the daily email and "Forgot your password?"). Works like Trevana Family's
 * page: the token is POSTed (so email scanners that open links early can't
 * use it up), the session starts, and the link's page opens. The URL is
 * replaced right away, so the token doesn't stay in the browser's history.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AppText, BrandHeader, Card, Screen, errorMessage } from "@trevana/ui";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { ActivityIndicator, View } from "react-native";
import { useApi, useSession } from "../../src/state/AppProvider";
import { colors, spacing } from "../../src/theme";

export default function OpenLink() {
  const api = useApi();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { token } = useLocalSearchParams<{ token: string }>();
  const { session, loaded, start } = useSession();
  const tried = useRef(false);

  const redeem = useMutation({
    mutationFn: (value: string) => api.redeemLink(value),
    onSuccess: async (result) => {
      if (result.tokens) await start({ user: result.user, tokens: result.tokens });
      await queryClient.invalidateQueries();
      router.replace(result.path as never);
    },
    onError: () => {
      if (session) router.replace("/");
    },
  });

  useEffect(() => {
    // Wait for the stored session, so the API knows who's already signed in.
    if (!loaded || tried.current || typeof token !== "string") return;
    tried.current = true;
    redeem.mutate(token);
  }, [loaded, token, redeem]);

  const failed = redeem.isError && !session;
  return (
    <Screen header={<BrandHeader subtitle="Uninterrupted Flow, Continuous Growth." />}>
      {failed ? (
        <Card style={{ gap: spacing.md }}>
          <AppText variant="h2" accessibilityRole="header">
            This link didn't work
          </AppText>
          <AppText color={colors.textMuted}>{errorMessage(redeem.error)}</AppText>
          <View style={{ gap: spacing.md, alignItems: "flex-start" }}>
            <Link href="/forgot-password">
              <AppText variant="bodyStrong" color={colors.primary}>
                Email me a new reset link
              </AppText>
            </Link>
            <Link href="/sign-in">
              <AppText variant="bodyStrong" color={colors.primary}>
                Sign in with my password
              </AppText>
            </Link>
          </View>
        </Card>
      ) : (
        <View style={{ alignItems: "center", gap: spacing.md, paddingVertical: spacing.xl }}>
          <ActivityIndicator color={colors.primary} />
          <AppText color={colors.textMuted}>Opening Trevana Focus…</AppText>
        </View>
      )}
    </Screen>
  );
}
