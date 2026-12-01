/**
 * "Forgot your password?": emails a reset link. The link signs the person in
 * and opens Change password, where the old password isn't needed (the API
 * decides that). Like the sign-in link, the answer is the same whether or not
 * the email has an account.
 */
import { useMutation } from "@tanstack/react-query";
import { Link } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { BrandHeader } from "../../src/components/brand";
import { Screen, errorMessage } from "../../src/components/Screen";
import { AppText, Button, Card, ErrorText, TextField } from "../../src/components/ui";
import { useApi } from "../../src/state/AppProvider";
import { colors, spacing } from "../../src/theme";

export default function ForgotPassword() {
  const api = useApi();
  const [email, setEmail] = useState("");
  const send = useMutation({ mutationFn: () => api.requestPasswordReset(email.trim()) });

  return (
    <Screen header={<BrandHeader subtitle="Building Habits, Together." />}>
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
              Enter your email and we'll send you a link to choose a new one.
            </AppText>
            <TextField
              label="Email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              inputMode="email"
              onSubmitEditing={() => send.mutate()}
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
