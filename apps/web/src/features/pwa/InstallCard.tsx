/**
 * "Add Trevana to your home screen": shown on phones (and in browsers that
 * offer an install dialog) until it's installed or the person dismisses it.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { View } from "react-native";
import { AppText, Button, Card } from "../../components/ui";
import { kv } from "../../lib/kv";
import { colors, spacing } from "../../theme";
import { INSTALL_STEPS } from "./install";
import { currentInstallHint, promptInstall, subscribeInstall } from "./pwa";

const DISMISSED_KEY = "trevana.installHintDismissed";

export function InstallCard() {
  const hint = useSyncExternalStore(subscribeInstall, currentInstallHint, () => null);
  const [dismissed, setDismissed] = useState<boolean | null>(null);

  useEffect(() => {
    void kv.get(DISMISSED_KEY).then((value) => setDismissed(value === "1"));
  }, []);

  if (hint === null || dismissed !== false) return null;
  const dismiss = () => {
    setDismissed(true);
    void kv.set(DISMISSED_KEY, "1").catch(() => undefined);
  };

  return (
    <Card style={{ gap: spacing.md }}>
      <AppText variant="h2" accessibilityRole="header">
        Add Trevana to your home screen
      </AppText>
      <AppText color={colors.textMuted}>{INSTALL_STEPS[hint]}</AppText>
      <View style={{ flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" }}>
        {hint === "prompt" && (
          <Button title="Install Trevana" onPress={() => void promptInstall()} />
        )}
        <Button title="Not now" variant="ghost" onPress={dismiss} />
      </View>
    </Card>
  );
}
