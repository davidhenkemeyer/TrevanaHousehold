/**
 * "Forgot your password?": emails a reset link that names Trevana Focus and
 * opens this app's Change password page, where the old password isn't needed
 * (the API decides that). The answer is the same whether or not the email
 * has an account. The account is shared, so the new password works in
 * Trevana Family too.
 */
import { useMutation } from "@tanstack/react-query";
import {
  AppText,
  BrandHeader,
  Button,
  Card,
  ErrorText,
  Screen,
  TextField,
  errorMessage,
} from "@trevana/ui";
import { Link } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "../../src/state/AppProvider";
import { colors, spacing } from "../../src/theme";

export default function ForgotPassword() {
  const api = useApi();
  const [email, setEmail] = useState("");
  const send = useMutation({ mutationFn: () => api.requestPasswordReset(email.trim()) });

  return (
    <Screen header={<BrandHeader subtitle="Uninterrupted Flow, Continuous Growth." />}>
      <Card style={{ gap: spacing.lg }}>
        {send.isSuccess ? (
          <>
            <AppText variant="h2" accessibilityRole="header">
              Check your email
            </AppText>
            <AppText color={colors.textMuted}>
              {`If ${email.trim()} has a Trevana account, a link to choose a new password is on its way. It works once, for 15 minutes. Open it on this device. Not there? Check your spam folder.`}
            </AppText>
            <Button title="Send another" variant="ghost" onPress={() => send.reset()} />
          </>
        ) : (
          <>
            <AppText variant="h2" accessibilityRole="header">
              Forgot your password?
            </AppText>
            <AppText color={colors.textMuted}>
              Enter your work email and we'll send you a link to choose a new one. It's the same
              password for every Trevana app.
            </AppText>
            <TextField
              label="Email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              inputMode="email"
              onSubmitEditing={() => email.includes("@") && send.mutate()}
            />
            <ErrorText message={errorMessage(send.error)} />
            <Button
              title="Email me a reset link"
              onPress={() => send.mutate()}
              loading={send.isPending}
              disabled={!email.includes("@")}
            />
          </>
        )}
      </Card>
      <View style={{ alignItems: "center" }}>
        <Link href="/sign-in">
          <AppText variant="bodyStrong" color={colors.primary}>
            Back to sign in
          </AppText>
        </Link>
      </View>
    </Screen>
  );
}
