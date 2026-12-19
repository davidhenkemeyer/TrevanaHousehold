import { useMutation } from "@tanstack/react-query";
import { Link } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import {
  AppText,
  BrandHeader,
  Button,
  Card,
  errorMessage,
  ErrorText,
  Screen,
  TextField,
} from "@trevana/ui";
import { useApi, useSession } from "../../src/state/AppProvider";
import { useServerFeatures } from "../../src/state/serverFeatures";
import { colors, spacing } from "../../src/theme";

export default function SignIn() {
  const api = useApi();
  const { start } = useSession();
  const features = useServerFeatures();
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
  // The public demo family (read-only), for a look around without signing up.
  const demo = useMutation({
    mutationFn: () => api.demoSession(),
    onSuccess: (auth) => start(auth),
  });

  return (
    <Screen header={<BrandHeader subtitle="Building Habits, Together." />}>
      <Card style={{ gap: spacing.lg }}>
        <AppText variant="h2">Sign in</AppText>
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
      <Card style={{ gap: spacing.sm }}>
        <AppText variant="h2">Just looking?</AppText>
        <AppText color={colors.textMuted}>
          Look around a demo family: chores, reviews, rewards, and progress. No sign-up needed.
        </AppText>
        <ErrorText message={errorMessage(demo.error)} />
        <Button
          title="Try the demo"
          variant="secondary"
          onPress={() => demo.mutate()}
          loading={demo.isPending}
        />
      </Card>
      <View style={{ gap: spacing.md, alignItems: "center" }}>
        <Link href="/sign-up" style={{ color: colors.primary }}>
          <AppText variant="bodyStrong" color={colors.primary}>
            New here? Create a family account
          </AppText>
        </Link>
        {features.email && (
          <>
            <Link href="/forgot-password">
              <AppText variant="bodyStrong" color={colors.primary}>
                Forgot your password?
              </AppText>
            </Link>
            <Link href="/email-link">
              <AppText variant="bodyStrong" color={colors.primary}>
                Email me a sign-in link instead
              </AppText>
            </Link>
          </>
        )}
      </View>
      {/* Kids with a code from a parent: their own account, or a phone set up for them. */}
      <View style={{ gap: spacing.sm, alignItems: "center" }}>
        <AppText variant="caption" color={colors.textMuted}>
          For kids
        </AppText>
        <Link href="/claim">
          <AppText variant="bodyStrong" color={colors.info}>
            Got a login code from a parent?
          </AppText>
        </Link>
        <Link href="/pair">
          <AppText variant="bodyStrong" color={colors.info}>
            Setting up a kid's phone? Enter a code
          </AppText>
        </Link>
      </View>
    </Screen>
  );
}
