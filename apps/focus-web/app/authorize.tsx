/**
 * The consent screen for connecting Claude: https://focus.trevana.app/authorize,
 * where the API's /oauth/authorize sends the browser (modules/oauth). The
 * person signs in if needed, sees who's asking and what it could do, and
 * allows or denies it; either way the browser goes back to Claude.
 *
 * Outside the (app) group, like go/[token]: it works signed out (sending
 * people to sign in and back) and isn't caught by the welcome redirect.
 * The API checks everything again; this screen only asks.
 */
import { useMutation, useQuery } from "@tanstack/react-query";
import { AppText, BrandHeader, Button, Card, ErrorText, Screen, errorMessage } from "@trevana/ui";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import {
  CONNECTOR_CAN,
  CONNECTOR_CANNOT,
  consentRequestFrom,
  forgetReturnTo,
  rememberReturnTo,
} from "../src/features/connect";
import { useApi, useSession } from "../src/state/AppProvider";
import { colors, spacing } from "../src/theme";

export default function Authorize() {
  const api = useApi();
  const router = useRouter();
  const params = useLocalSearchParams();
  const { session, loaded } = useSession();
  const request = consentRequestFrom(params);
  // Back from signing in: the way back has done its job.
  useEffect(() => {
    if (session) forgetReturnTo();
  }, [session]);

  const info = useQuery({
    queryKey: ["consent", request?.clientId, request?.redirectUri],
    queryFn: () => api.consentInfo(request!),
    enabled: loaded && !!session && request !== null,
    retry: false,
  });
  const decide = useMutation({
    mutationFn: (approve: boolean) => api.decideConsent({ ...request!, approve }),
    // Back to Claude, with the code (or the refusal).
    onSuccess: ({ redirectTo }) => globalThis.location.assign(redirectTo),
  });

  const header = <BrandHeader subtitle="Uninterrupted Flow, Continuous Growth." />;
  const message = (
    title: string,
    body: string,
    action?: { title: string; onPress: () => void },
  ) => (
    <Screen header={header}>
      <Card style={{ gap: spacing.md }}>
        <AppText variant="h2" accessibilityRole="header">
          {title}
        </AppText>
        <AppText color={colors.textMuted}>{body}</AppText>
        {action && <Button title={action.title} onPress={action.onPress} />}
      </Card>
    </Screen>
  );

  if (!loaded) return <Waiting header={header} />;
  if (!request) {
    return message(
      "This link is incomplete",
      "Go back to Claude and start connecting Trevana Focus again.",
    );
  }
  if (!session) {
    const here = `/authorize${globalThis.location?.search ?? ""}`;
    return message(
      "Connect Claude to Trevana Focus",
      "Sign in with your Trevana account to continue.",
      {
        title: "Sign in",
        onPress: () => {
          rememberReturnTo(here);
          router.push("/sign-in");
        },
      },
    );
  }
  if (info.isPending) return <Waiting header={header} />;
  if (info.isError) return message("Can't connect", errorMessage(info.error) ?? "Try again.");
  if (!info.data.canConnect) {
    return message("Can't connect yet", info.data.reason ?? "", {
      title: "Open Trevana Focus",
      onPress: () => router.replace("/"),
    });
  }

  const { clientName, redirectHost } = info.data;
  return (
    <Screen header={header}>
      <Card style={{ gap: spacing.lg }}>
        <AppText variant="h2" accessibilityRole="header">
          Connect {clientName} to Trevana Focus?
        </AppText>
        <AppText>
          {clientName} ({redirectHost}) is asking to use your Trevana Focus as{" "}
          {session.user.displayName}.
        </AppText>
        <List title="It will be able to" items={CONNECTOR_CAN} />
        <List title="It won't" items={CONNECTOR_CANNOT} />
        <AppText variant="caption" color={colors.textMuted}>
          What it reads goes to {clientName} under your own agreement with its maker. You can
          disconnect it any time in Me.
        </AppText>
        <ErrorText message={errorMessage(decide.error)} />
        <View style={{ gap: spacing.sm }}>
          <Button
            title="Allow"
            loading={decide.isPending && decide.variables === true}
            onPress={() => decide.mutate(true)}
          />
          <Button
            title="Don't allow"
            variant="ghost"
            loading={decide.isPending && decide.variables === false}
            onPress={() => decide.mutate(false)}
          />
        </View>
      </Card>
    </Screen>
  );
}

function List({ title, items }: { title: string; items: readonly string[] }) {
  return (
    <View style={{ gap: spacing.xs }}>
      <AppText variant="bodyStrong">{title}</AppText>
      {items.map((item) => (
        <AppText key={item} color={colors.textMuted}>
          • {item}
        </AppText>
      ))}
    </View>
  );
}

function Waiting({ header }: { header: React.ReactNode }) {
  return (
    <Screen header={header}>
      <View style={{ alignItems: "center", paddingVertical: spacing.xl }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    </Screen>
  );
}
