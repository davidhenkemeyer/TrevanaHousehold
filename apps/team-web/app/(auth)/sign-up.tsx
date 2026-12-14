/**
 * Creating a Trevana account from Trevana Team. The workspace comes next
 * (the welcome screen), or the invitation they opened, if any.
 */
import { useMutation } from "@tanstack/react-query";
import {
  AgreementNote,
  AppText,
  BackLink,
  BrandHeader,
  Button,
  Card,
  ErrorText,
  Screen,
  TextField,
  errorMessage,
} from "@trevana/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useApi, useSession } from "../../src/state/AppProvider";
import { colors, spacing } from "../../src/theme";

export default function SignUp() {
  const api = useApi();
  const router = useRouter();
  const { start } = useSession();
  const [displayName, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const signUp = useMutation({
    mutationFn: () => api.signup({ email, password, displayName }),
    onSuccess: (auth) => start(auth),
  });
  const ready = displayName.trim() !== "" && email.includes("@") && password.length >= 8;

  return (
    <Screen header={<BrandHeader subtitle="Precision Execution for Modern Teams." />}>
      <BackLink onPress={() => (router.canGoBack() ? router.back() : router.replace("/sign-in"))} />
      <Card style={{ gap: spacing.lg }}>
        <AppText variant="h2" accessibilityRole="header">
          Create your account
        </AppText>
        <AppText color={colors.textMuted}>
          Free for up to 5 people, with 30 days of Pro to start. No card needed.
        </AppText>
        <TextField
          label="Your name"
          value={displayName}
          onChangeText={setName}
          autoComplete="name"
        />
        <TextField
          label="Work email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          inputMode="email"
        />
        <TextField
          label="Password (at least 8 characters)"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="new-password"
          onSubmitEditing={() => ready && signUp.mutate()}
        />
        <ErrorText message={errorMessage(signUp.error)} />
        <Button
          title="Create account"
          onPress={() => signUp.mutate()}
          loading={signUp.isPending}
          disabled={!ready}
        />
        <AgreementNote />
      </Card>
    </Screen>
  );
}
