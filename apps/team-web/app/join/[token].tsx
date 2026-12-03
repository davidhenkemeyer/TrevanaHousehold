/**
 * An invitation link (team.trevana.app/join/<token>). Shows who invited them
 * to what; signed in, they accept here. Signed out, they sign in or create an
 * account with the invited address and come back here automatically.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppText, BrandHeader, Button, Card, ErrorText, Screen, errorMessage } from "@trevana/ui";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { useApi, useSession, useWorkspace } from "../../src/state/AppProvider";
import { pendingJoin } from "../../src/state/pendingJoin";
import { colors, spacing } from "../../src/theme";

export default function Join() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const api = useApi();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { session, signOut } = useSession();
  const { chooseWorkspace } = useWorkspace();
  const preview = useQuery({
    queryKey: ["invite", token],
    queryFn: () => api.previewInvite(token!),
    enabled: typeof token === "string",
    retry: false,
  });
  useEffect(() => {
    if (token) void pendingJoin.set(token);
  }, [token]);

  const accept = useMutation({
    mutationFn: () => api.acceptInvite(token!),
    onSuccess: async (result) => {
      await pendingJoin.clear();
      await chooseWorkspace(result.workspaceId);
      await queryClient.invalidateQueries({ queryKey: ["workspaces"] });
      router.replace("/");
    },
  });

  const invite = preview.data;
  const wrongPerson =
    session !== null &&
    invite !== undefined &&
    session.user.email?.toLowerCase() !== invite.email.toLowerCase();

  return (
    <Screen header={<BrandHeader subtitle="Precision Execution for Modern Teams." />}>
      <Card style={{ gap: spacing.lg }}>
        {preview.isLoading ? (
          <AppText color={colors.textMuted}>Opening your invitation…</AppText>
        ) : preview.error || !invite ? (
          <>
            <AppText variant="h2" accessibilityRole="header">
              This invitation can't be used
            </AppText>
            <ErrorText message={errorMessage(preview.error)} />
            <Button
              title="Go to Trevana Team"
              variant="secondary"
              onPress={() => router.replace("/")}
            />
          </>
        ) : (
          <>
            <AppText variant="h2" accessibilityRole="header">
              {`Join ${invite.workspaceName}`}
            </AppText>
            <AppText color={colors.textMuted}>
              {`${invite.inviterName} invited ${invite.email} to work together on Trevana Team.`}
            </AppText>
            {session === null ? (
              <>
                <Button title="Create an account" onPress={() => router.push("/sign-up")} />
                <Button
                  title="I already have a Trevana account"
                  variant="secondary"
                  onPress={() => router.push("/sign-in")}
                />
              </>
            ) : wrongPerson ? (
              <>
                <AppText color={colors.danger}>
                  {`You're signed in as ${session.user.email ?? "someone else"}. Sign in as ${invite.email} to accept.`}
                </AppText>
                <Button title="Sign out" variant="secondary" onPress={() => void signOut()} />
              </>
            ) : (
              <>
                <ErrorText message={errorMessage(accept.error)} />
                <Button
                  title={`Join ${invite.workspaceName}`}
                  onPress={() => accept.mutate()}
                  loading={accept.isPending}
                />
              </>
            )}
          </>
        )}
      </Card>
    </Screen>
  );
}
