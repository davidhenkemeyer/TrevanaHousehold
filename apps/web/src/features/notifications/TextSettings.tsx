/**
 * "Daily text" in notification settings (Pro, parents): add a number with
 * consent, confirm it with the texted code, switch the daily text on or off,
 * or remove the number. The API enforces every rule; this only shows them.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatUsPhone } from "@trevana/domain";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { ToggleRow } from "../../components/forms";
import { errorMessage } from "../../components/Screen";
import { AppText, Button, Checkbox, ErrorText, TextField } from "../../components/ui";
import { useApi } from "../../state/AppProvider";
import { colors, spacing } from "../../theme";
import { ProBadge, useHasFeature } from "../pro/ProBadge";

export function TextSettings({
  enabled,
  onEnabledChange,
}: {
  /** The daily-text channel in this family's settings. */
  enabled: boolean;
  onEnabledChange: (on: boolean) => void;
}) {
  const api = useApi();
  const router = useRouter();
  const queryClient = useQueryClient();
  const pro = useHasFeature("textMessages");
  const status = useQuery({ queryKey: ["texts"], queryFn: () => api.textsStatus() });
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["texts"] }),
      queryClient.invalidateQueries({ queryKey: ["notifications"] }),
    ]);
  const sendCode = useMutation({
    mutationFn: () => api.startPhone({ phone, consent: true }),
    onSuccess: () => setCodeSent(true),
  });
  const confirm = useMutation({
    mutationFn: () => api.confirmPhone({ code }),
    onSuccess: () => {
      setCodeSent(false);
      setCode("");
      void refresh();
    },
  });
  const remove = useMutation({ mutationFn: () => api.removePhone(), onSuccess: refresh });

  const s = status.data;
  if (!s) return null;
  const title = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
      <AppText>Daily text</AppText>
      <ProBadge feature="textMessages" />
    </View>
  );

  if (!s.available) {
    return (
      <View style={{ gap: spacing.xxs }}>
        {title}
        <AppText variant="caption" color={colors.textMuted}>
          Texts aren't available yet.
        </AppText>
      </View>
    );
  }
  if (!pro) {
    return (
      <View style={{ gap: spacing.sm }}>
        {title}
        <AppText variant="caption" color={colors.textMuted}>
          Get the morning summary by text, with a link straight into the app. Part of Trevana Pro.
        </AppText>
        <Button title="See Trevana Pro" variant="secondary" onPress={() => router.push("/pro")} />
      </View>
    );
  }

  if (s.phone) {
    return (
      <View style={{ gap: spacing.sm }}>
        {s.optedOut ? (
          <View style={{ gap: spacing.xxs }}>
            {title}
            <AppText variant="caption" color={colors.textMuted}>
              {`You replied STOP, so ${formatUsPhone(s.phone)} gets no texts. Reply START to one of our texts to turn them back on.`}
            </AppText>
          </View>
        ) : (
          <ToggleRow
            label="Daily text"
            hint={`A short summary each morning to ${formatUsPhone(s.phone)}.`}
            value={enabled}
            onChange={onEnabledChange}
          />
        )}
        <ErrorText message={errorMessage(remove.error)} />
        <Button
          title="Remove my number"
          variant="ghost"
          onPress={() => remove.mutate()}
          loading={remove.isPending}
        />
      </View>
    );
  }

  return (
    <View style={{ gap: spacing.md }}>
      {title}
      <AppText variant="caption" color={colors.textMuted}>
        Get the morning summary by text, with a link straight into the app.
      </AppText>
      {codeSent ? (
        <>
          <TextField
            label="Code from the text"
            value={code}
            onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            onSubmitEditing={() => confirm.mutate()}
          />
          <ErrorText message={errorMessage(confirm.error)} />
          <Button
            title="Confirm my number"
            onPress={() => confirm.mutate()}
            loading={confirm.isPending}
            disabled={code.length !== 6}
          />
          <Button
            title="Use a different number"
            variant="ghost"
            onPress={() => {
              setCodeSent(false);
              setCode("");
            }}
          />
        </>
      ) : (
        <>
          <TextField
            label="Mobile number (US or Canada)"
            value={phone}
            onChangeText={setPhone}
            inputMode="tel"
            autoComplete="tel"
            placeholder="(555) 234-5678"
          />
          <Checkbox
            checked={consent}
            label={s.consentText}
            onToggle={() => setConsent((c) => !c)}
            mutedWhenChecked={false}
          />
          <ErrorText message={errorMessage(sendCode.error)} />
          <Button
            title="Text me a code"
            onPress={() => sendCode.mutate()}
            loading={sendCode.isPending}
            disabled={!consent || phone.replace(/\D/g, "").length < 10}
          />
        </>
      )}
    </View>
  );
}
