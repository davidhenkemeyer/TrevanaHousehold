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
import { useApi, useSession } from "../../src/state/AppProvider";
import { colors, spacing } from "../../src/theme";

export default function SignIn() {
  const api = useApi();
  const { start } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const signIn = useMutation({
    mutationFn: () => api.login({ email, password }),
    onSuccess: (auth) => start(auth),
  });
  // The button always looks ready; pressed too early, it says what's missing.
  const [missing, setMissing] = useState(false);
  const submit = () => {
    if (!email.trim() || !password) return setMissing(true);
    setMissing(false);
    signIn.mutate();
  };

  return (
    <Screen header={<BrandHeader subtitle="Precision Execution for Modern Teams." />}>
      <Card style={{ gap: spacing.lg }}>
        <AppText variant="h2" accessibilityRole="header">
          Sign in
        </AppText>
        <AppText color={colors.textMuted}>One Trevana account works in every Trevana app.</AppText>
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          inputMode="email"
        />
        <TextField
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="current-password"
          onSubmitEditing={submit}
        />
        <ErrorText
          message={missing ? "Enter your email and password." : errorMessage(signIn.error)}
        />
        <Button title="Sign in" onPress={submit} loading={signIn.isPending} />
      </Card>
      <View style={{ gap: spacing.md, alignItems: "center" }}>
        <Link href="/forgot-password">
          <AppText variant="bodyStrong" color={colors.primary}>
            Forgot your password?
          </AppText>
        </Link>
        <Link href="/sign-up">
          <AppText variant="bodyStrong" color={colors.primary}>
            New here? Start a free workspace
          </AppText>
        </Link>
      </View>
    </Screen>
  );
}
