/**
 * "By creating an account, you agree to the Terms of service and Privacy
 * policy." for the sign-up screens. The documents live in the Family web app
 * (trevana.app/terms and /privacy) and cover every Trevana app; on the web
 * the links open in a new tab, so a half-filled form isn't lost.
 */
import { Linking, Text } from "react-native";
import { colors } from "@trevana/app-theme";
import { AppText } from "./ui";

/** Where the documents are: "" in the Family app itself, "https://trevana.app" elsewhere. */
export const LEGAL_BASE_URL = "https://trevana.app";

export function AgreementNote({ baseUrl = LEGAL_BASE_URL }: { baseUrl?: string }) {
  const link = (label: string, path: "/terms" | "/privacy") => (
    // Plain Text inside AppText: it inherits the caption style, and can be a link.
    <Text
      accessibilityRole="link"
      onPress={() => void Linking.openURL(`${baseUrl}${path}`)}
      style={{ color: colors.primary, textDecorationLine: "underline" }}
    >
      {label}
    </Text>
  );
  return (
    <AppText variant="caption" color={colors.textMuted} style={{ textAlign: "center" }}>
      By creating an account, you agree to the {link("Terms of service", "/terms")} and{" "}
      {link("Privacy policy", "/privacy")}.
    </AppText>
  );
}
