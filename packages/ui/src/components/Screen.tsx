import type { ReactNode } from "react";
import { type RefreshControlProps, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, spacing } from "@trevana/app-theme";

/** How wide a screen's content may grow: a phone-width column, or most of a desktop. */
export const SCREEN_MAX_WIDTH = { regular: 640, wide: 1440 } as const;

/**
 * Standard screen: safe-area aware, scrollable, the theme's background, and
 * centered on wide screens. Most screens read best as one column
 * (`regular`); boards and other side-by-side layouts use `wide`.
 */
export function Screen({
  children,
  header,
  refreshControl,
  width = "regular",
}: {
  children: ReactNode;
  header?: ReactNode;
  refreshControl?: React.ReactElement<RefreshControlProps>;
  width?: keyof typeof SCREEN_MAX_WIDTH;
}) {
  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.background }}
      edges={["top", "left", "right"]}
    >
      <ScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        {...(refreshControl && { refreshControl })}
      >
        {header}
        <View
          style={{
            padding: spacing.lg,
            gap: spacing.lg,
            width: "100%",
            maxWidth: SCREEN_MAX_WIDTH[width],
            alignSelf: "center",
          }}
        >
          {children}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
