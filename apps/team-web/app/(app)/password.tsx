/**
 * Change password (from Settings, or from a reset link). The API says whether
 * the current password is needed: it isn't just after signing in from an
 * emailed link. A change signs out the person's other devices (in both
 * Trevana apps) and keeps this one signed in.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AppText,
  BackLink,
  Button,
  Card,
  ErrorText,
  GradientHeader,
  Screen,
  TextField,
  errorMessage,
} from "@trevana/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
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
          <AppText color={colors.textMuted}>This account signs in without a password.</AppText>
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
          <AppText variant="caption" color={colors.textMuted}>
            The same password signs you in to Trevana Team and Trevana Family.
          </AppText>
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
