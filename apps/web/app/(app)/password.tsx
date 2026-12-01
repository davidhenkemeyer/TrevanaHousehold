/**
 * Change password (from Me). The API says whether the current password is
 * needed: it isn't just after signing in from an emailed link, which is how
 * someone who forgot it gets here. A change signs out the person's other
 * devices and keeps this one signed in.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { GradientHeader } from "../../src/components/brand";
import { BackLink } from "../../src/components/forms";
import { Screen, errorMessage } from "../../src/components/Screen";
import { AppText, Button, Card, ErrorText, TextField } from "../../src/components/ui";
import { useApi } from "../../src/state/AppProvider";
import { colors, spacing } from "../../src/theme";

export default function ChangePassword() {
  const api = useApi();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const status = useQuery({ queryKey: ["passwordStatus"], queryFn: () => api.passwordStatus() });
  const needsCurrent = status.data?.needsCurrentPassword ?? true;

  const save = useMutation({
    mutationFn: () =>
      api.changePassword({ newPassword: next, ...(needsCurrent && { currentPassword: current }) }),
    onSuccess: () => {
      setCurrent("");
      setNext("");
      void queryClient.invalidateQueries({ queryKey: ["passwordStatus"] });
    },
  });
  const ready = next.length >= 8 && (!needsCurrent || current.length > 0);
  // From a reset link there's no screen to go back to.
  const done = () => (router.canGoBack() ? router.back() : router.replace("/"));

  return (
    <Screen
      header={
        <GradientHeader>
          <BackLink onPress={done} />
          <AppText variant="h1" color={colors.onGradient} accessibilityRole="header">
            Change password
          </AppText>
        </GradientHeader>
      }
    >
      {save.isSuccess ? (
        <Card style={{ gap: spacing.md }}>
          <AppText variant="h2" accessibilityRole="header">
            Password changed
          </AppText>
          <AppText color={colors.textMuted}>
            {save.data.emailed
              ? "You're still signed in here, and your other devices were signed out. We've emailed you a note about the change."
              : "You're still signed in here, and your other devices were signed out."}
          </AppText>
          <Button title="Done" onPress={done} />
        </Card>
      ) : status.data && !status.data.hasPassword ? (
        <Card>
          <AppText color={colors.textMuted}>
            This profile signs in without a password. A parent can give it its own login from
            Family.
          </AppText>
        </Card>
      ) : (
        <Card style={{ gap: spacing.lg }}>
          {needsCurrent ? (
            <>
              <TextField
                label="Current password"
                value={current}
                onChangeText={setCurrent}
                secureTextEntry
                autoComplete="current-password"
              />
              <AppText variant="caption" color={colors.textMuted}>
                {
                  'Forgot it? Sign out and tap "Forgot your password?" on the sign-in screen. The emailed link brings you back here without needing the old one.'
                }
              </AppText>
            </>
          ) : (
            <AppText color={colors.textMuted}>
              You signed in from an emailed link, so you can set a new password without the old one.
            </AppText>
          )}
          <TextField
            label="New password (at least 8 characters)"
            value={next}
            onChangeText={setNext}
            secureTextEntry
            autoComplete="new-password"
            onSubmitEditing={() => ready && save.mutate()}
          />
          <ErrorText message={errorMessage(status.error ?? save.error)} />
          <Button
            title="Change password"
            onPress={() => save.mutate()}
            loading={save.isPending}
            disabled={!ready || status.isLoading}
          />
        </Card>
      )}
    </Screen>
  );
}
