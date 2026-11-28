/**
 * A strip across the top of the app while someone is in the public demo:
 * it's read-only, here's the parent PIN for switching back from a kid, and a
 * way to sign up for real.
 */
import { useRouter } from "expo-router";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "../../components/ui";
import { useMe, useSession } from "../../state/AppProvider";
import { colors, spacing } from "../../theme";

/** Matches DEMO_PARENT_PIN in the API (modules/demo). */
export const DEMO_PARENT_PIN = "1234";

export function DemoBanner() {
  const me = useMe();
  const { signOut } = useSession();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  if (!me.data?.user.isDemo) return null;

  return (
    <View
      accessibilityRole="summary"
      style={{
        backgroundColor: colors.attention,
        paddingTop: insets.top + spacing.xs,
        paddingBottom: spacing.xs,
        paddingHorizontal: spacing.lg,
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.md,
        flexWrap: "wrap",
      }}
    >
      <AppText variant="caption" color={colors.onPrimary} style={{ flex: 1 }}>
        {`You're looking at a demo family. Changes are turned off. Parent PIN: ${DEMO_PARENT_PIN}.`}
      </AppText>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          void signOut().then(() => router.replace("/sign-up"));
        }}
      >
        <AppText variant="bodyStrong" color={colors.onPrimary}>
          Sign up free ›
        </AppText>
      </Pressable>
    </View>
  );
}
