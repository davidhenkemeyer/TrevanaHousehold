/**
 * "ntfy app" in notification settings: notifications through the free ntfy
 * app (Android, iPhone, desktop), on the person's own random topic. Shown
 * only when the server has an ntfy server set (NTFY_URL).
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Linking, View } from "react-native";
import { ToggleRow } from "../../components/forms";
import { errorMessage } from "../../components/Screen";
import { AppText, Button, ErrorText } from "../../components/ui";
import { useApi } from "../../state/AppProvider";
import { colors, spacing } from "../../theme";

export function NtfySettings({
  enabled,
  onEnabledChange,
}: {
  enabled: boolean;
  onEnabledChange: (on: boolean) => void;
}) {
  const api = useApi();
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: ["ntfy"], queryFn: () => api.ntfyStatus() });
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["ntfy"] }),
      queryClient.invalidateQueries({ queryKey: ["notifications"] }),
    ]);
  const setUp = useMutation({ mutationFn: () => api.setUpNtfy(), onSuccess: refresh });
  const remove = useMutation({ mutationFn: () => api.removeNtfy(), onSuccess: refresh });
  const test = useMutation({ mutationFn: () => api.testNtfy() });

  const s = status.data;
  if (!s?.available) return null;
  const error = errorMessage(setUp.error ?? remove.error ?? test.error);

  if (!s.topic || !s.subscribeUrl) {
    return (
      <View style={{ gap: spacing.sm }}>
        <AppText>ntfy app</AppText>
        <AppText variant="caption" color={colors.textMuted}>
          Get your daily summary and alerts in the free ntfy app (Android, iPhone, or desktop). No
          need to add Trevana to your home screen.
        </AppText>
        <ErrorText message={error} />
        <Button
          title="Set up ntfy"
          variant="secondary"
          onPress={() => setUp.mutate()}
          loading={setUp.isPending}
        />
      </View>
    );
  }

  return (
    <View style={{ gap: spacing.sm }}>
      <ToggleRow
        label="ntfy app"
        hint={`In the ntfy app, subscribe to "${s.topic}" on ${s.server ?? "your ntfy server"}. Keep the name private: anyone who has it can read your notifications.`}
        value={enabled}
        onChange={onEnabledChange}
      />
      <ErrorText message={error} />
      {test.isSuccess && (
        <AppText variant="caption" color={colors.primary}>
          Sent! It should appear in the ntfy app in a few seconds.
        </AppText>
      )}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
        <Button
          title="Open in ntfy"
          variant="secondary"
          onPress={() => void Linking.openURL(s.subscribeUrl!)}
        />
        <Button
          title="Send a test"
          variant="ghost"
          onPress={() => test.mutate()}
          loading={test.isPending}
        />
        <Button
          title="Remove"
          variant="ghost"
          onPress={() => remove.mutate()}
          loading={remove.isPending}
        />
      </View>
    </View>
  );
}
