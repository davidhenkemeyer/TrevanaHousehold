/**
 * Where every one-tap link lands: https://trevana.app/go/<token>, from the
 * daily email or text, a sign-in email, or the "confirm your email" email.
 *
 * Posts the token (a POST from the page, so email scanners that open links in
 * advance can't use them up), starts the session the API returns, and opens
 * the screen the link is for. The URL is replaced right away, so the token
 * doesn't stay in the browser's history.
 *
 * Already signed in and the link was used or expired? The API still says
 * which screen to open when it's the same person; if it can't tell, Today
 * opens instead of an error, because the person clearly wants to be here.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { ActivityIndicator, View } from "react-native";
import { BrandHeader } from "../../src/components/brand";
import { Screen, errorMessage } from "../../src/components/Screen";
import { AppText, Card } from "../../src/components/ui";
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
      // The link may have just confirmed the email address.
      await queryClient.invalidateQueries({ queryKey: ["me"] });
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
    <Screen header={<BrandHeader subtitle="Building Habits, Together." />}>
      {failed ? (
        <Card style={{ gap: spacing.md }}>
          <AppText variant="h2" accessibilityRole="header">
            This link didn't work
          </AppText>
          <AppText color={colors.textMuted}>{errorMessage(redeem.error)}</AppText>
          <View style={{ gap: spacing.md, alignItems: "flex-start" }}>
            <Link href="/email-link">
              <AppText variant="bodyStrong" color={colors.primary}>
                Email me a new sign-in link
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
          <AppText color={colors.textMuted}>Opening Trevana…</AppText>
        </View>
      )}
    </Screen>
  );
}
