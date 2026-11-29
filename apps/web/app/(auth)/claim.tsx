/**
 * A kid's side of "Give them their own login": the code a parent showed them,
 * plus the email and password they choose. Their profile (history, points,
 * badges) stays theirs; from then on they sign in like a parent does, and a
 * parent can make them a parent.
 */
import { useMutation } from "@tanstack/react-query";
import { Link } from "expo-router";
import { useState } from "react";
import { BrandHeader } from "../../src/components/brand";
import { Screen, errorMessage } from "../../src/components/Screen";
import { AppText, Button, Card, ErrorText, TextField } from "../../src/components/ui";
import { useApi, useDeviceMode, useSession } from "../../src/state/AppProvider";
import { colors, spacing } from "../../src/theme";

/** Formats as the user types: "abcd2" → "ABCD-2". */
function formatCode(input: string): string {
  const raw = input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);
  return raw.length > 4 ? `${raw.slice(0, 4)}-${raw.slice(4)}` : raw;
}

export default function Claim() {
  const api = useApi();
  const { start } = useSession();
  const { setDeviceMode } = useDeviceMode();
  const [code, setCode] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const claim = useMutation({
    mutationFn: () => api.claimLogin({ code, email: email.trim(), password }),
    onSuccess: async (auth) => {
      await setDeviceMode("personal"); // their own device
      await start(auth);
    },
  });

  return (
    <Screen header={<BrandHeader subtitle="Your own Trevana login." />}>
      <Card style={{ gap: spacing.lg }}>
        <AppText variant="h2" accessibilityRole="header">
          Set up your login
        </AppText>
        <AppText color={colors.textMuted}>
          A parent can make the code in Family, under your name: "Give them their own login". Codes
          work once, for 30 minutes.
        </AppText>
        <TextField
          label="Code"
          value={code}
          onChangeText={(v) => setCode(formatCode(v))}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder="ABCD-2345"
          style={{ fontFamily: "RobotoMono_500Medium", fontSize: 24, letterSpacing: 4 }}
        />
        <TextField
          label="Your email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          inputMode="email"
        />
        <TextField
          label="Choose a password (at least 8 characters)"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="new-password"
          onSubmitEditing={() => claim.mutate()}
        />
        <ErrorText message={errorMessage(claim.error)} />
        <Button
          title="Set up my login"
          onPress={() => claim.mutate()}
          loading={claim.isPending}
          disabled={
            code.replace("-", "").length !== 8 || !email.includes("@") || password.length < 8
          }
        />
      </Card>
      <Link href="/sign-in" style={{ alignSelf: "center" }}>
        <AppText variant="bodyStrong" color={colors.primary}>
          Back to sign in
        </AppText>
      </Link>
    </Screen>
  );
}
