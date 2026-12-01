/**
 * "Email me a sign-in link": sign in without a password, which is easiest on
 * a phone (and doubles as "forgot my password"). The API answers the same
 * whether or not the email has an account, and so does this screen.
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

export default function EmailLink() {
  const api = useApi();
  const [email, setEmail] = useState("");
  const send = useMutation({ mutationFn: () => api.emailSignInLink(email.trim()) });

  return (
    <Screen header={<BrandHeader subtitle="Building Habits, Together." />}>
      <Card style={{ gap: spacing.lg }}>
        {send.isSuccess ? (
          <>
            <AppText variant="h2" accessibilityRole="header">
              Check your email
            </AppText>
            <AppText color={colors.textMuted}>
              {`If ${email.trim()} has a Trevana account, a sign-in link is on its way. It works once, for 15 minutes. Open it on this device to sign in here. Forgot your password? Once you're in, set a new one from Me, Change password.`}
            </AppText>
            <Button title="Send another" variant="ghost" onPress={() => send.reset()} />
          </>
        ) : (
          <>
            <AppText variant="h2" accessibilityRole="header">
              Email me a sign-in link
            </AppText>
            <AppText color={colors.textMuted}>
              No password needed: we'll email you a link that signs you in.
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
              title="Email me a link"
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
            Sign in with a password instead
          </AppText>
        </Link>
      </View>
    </Screen>
  );
}
