/**
 * Shows the privacy policy or the terms (content.ts). Public: works signed in
 * or out, and Team and Focus link here.
 */
import { AppText, BackLink, Card, GradientHeader, Screen } from "@trevana/ui";
import { Link, useRouter } from "expo-router";
import { View } from "react-native";
import { colors, spacing } from "../../theme";
import type { LegalDocument } from "./content";

export function LegalPage({
  document,
  other,
}: {
  document: LegalDocument;
  /** The other document, linked at the bottom. */
  other: { href: "/privacy" | "/terms"; label: string };
}) {
  const router = useRouter();
  return (
    <Screen
      header={
        <GradientHeader>
          <BackLink onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
          <AppText variant="h1" color={colors.onGradient} accessibilityRole="header">
            {document.title}
          </AppText>
        </GradientHeader>
      }
    >
      <Card style={{ gap: spacing.md }}>
        {document.intro.map((p) => (
          <AppText key={p}>{p}</AppText>
        ))}
      </Card>
      {document.sections.map((section) => (
        <Card key={section.heading} style={{ gap: spacing.sm }}>
          <AppText variant="h2" accessibilityRole="header">
            {section.heading}
          </AppText>
          {section.paragraphs?.map((p) => (
            <AppText key={p}>{p}</AppText>
          ))}
          {section.bullets && (
            <View accessibilityRole="list" style={{ gap: spacing.xs }}>
              {section.bullets.map((b) => (
                <View key={b} style={{ flexDirection: "row", gap: spacing.sm }}>
                  <AppText color={colors.textMuted}>•</AppText>
                  <AppText style={{ flex: 1 }}>{b}</AppText>
                </View>
              ))}
            </View>
          )}
          {section.after?.map((p) => (
            <AppText key={p}>{p}</AppText>
          ))}
        </Card>
      ))}
      <Link href={other.href} style={{ alignSelf: "center" }}>
        <AppText variant="bodyStrong" color={colors.primary}>
          {other.label}
        </AppText>
      </Link>
    </Screen>
  );
}
