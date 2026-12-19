/**
 * The landing page: what a signed-out visitor sees at an app's address
 * (trevana.app, team.trevana.app, focus.trevana.app) before signing in.
 *
 * "People see the glass before they taste the juice": this page is the
 * glass. It says what the app does in plain words, shows the real screens
 * and the short video, and states the prices, with Start free first and
 * Sign in in the corner for people who already have an account.
 *
 * Each app passes its own words, screens, and prices (its
 * src/features/landing/content.ts); the theme comes from @trevana/app-theme.
 * The video plays only when tapped (no autoplay, no preloading).
 */
import { LinearGradient } from "expo-linear-gradient";
import { createElement, type ReactNode } from "react";
import { Image, Linking, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { appName, colors, radii, spacing } from "@trevana/app-theme";
import { TrevanaMark } from "./brand";
import { AppText, Card, ErrorText } from "./ui";

export interface LandingFeature {
  title: string;
  body: string;
  /** A phone screenshot, served from the app (e.g. /landing/today.jpg). */
  image: string;
  /** What the screenshot shows, for screen readers. */
  alt: string;
}

export interface LandingPlan {
  name: string;
  price: string;
  /** "/ month", "/ person / month". */
  per?: string;
  /** A line under the price ("or $34.99 a year"). */
  note?: string;
  features: readonly string[];
  /** The plan to draw the eye to. */
  featured?: boolean;
}

export interface LandingContent {
  /** What the app does, in plain words. */
  headline: string;
  subhead: string;
  /** Under the buttons, e.g. "30 days of Pro free. No card needed." */
  trialLine: string;
  video: { src: string; poster: string; label: string };
  features: readonly LandingFeature[];
  plans: readonly LandingPlan[];
  pricingNote: string;
  /** The other Trevana apps, for the footer. */
  otherApps: readonly { name: string; line: string; url: string }[];
}

/** Wider than this, the hero and features sit side by side. */
const WIDE = 900;
const MAX_WIDTH = 1120;

export function LandingPage({
  content,
  onStart,
  onSignIn,
  demo,
  legalBaseUrl,
}: {
  content: LandingContent;
  onStart: () => void;
  onSignIn: () => void;
  /** Family's read-only demo family. */
  demo?: { onPress: () => void; loading: boolean; error: string | null };
  /** Where the privacy policy and terms are ("" in Family, https://trevana.app elsewhere). */
  legalBaseUrl: string;
}) {
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;
  const column = { width: "100%", maxWidth: MAX_WIDTH, alignSelf: "center" } as const;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }}>
      <LinearGradient
        colors={colors.gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ paddingHorizontal: spacing.xl, paddingBottom: spacing.xxxl }}
      >
        <View style={column}>
          {/* Top bar: the app, and Sign in for people who already have an account. */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingVertical: spacing.lg,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
              <TrevanaMark size={36} />
              <AppText variant="h2" color={colors.onGradient}>
                {appName}
              </AppText>
            </View>
            <Pressable accessibilityRole="link" onPress={onSignIn} hitSlop={8}>
              <AppText variant="bodyStrong" color={colors.onGradient}>
                Sign in
              </AppText>
            </Pressable>
          </View>

          {/* The hero: what it is, the first step, and the video. */}
          <View
            style={{
              flexDirection: wide ? "row" : "column",
              gap: wide ? spacing.xxxl : spacing.xl,
              alignItems: wide ? "center" : "stretch",
              paddingTop: wide ? spacing.xxl : spacing.md,
            }}
          >
            <View style={{ flex: wide ? 5 : undefined, gap: spacing.lg }}>
              <AppText
                variant="display"
                color={colors.onGradient}
                accessibilityRole="header"
                style={wide ? { fontSize: 44, lineHeight: 54 } : undefined}
              >
                {content.headline}
              </AppText>
              <AppText color={colors.onGradient} style={{ fontSize: 18, lineHeight: 28 }}>
                {content.subhead}
              </AppText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.md }}>
                <HeroButton title="Start free" onPress={onStart} solid />
                {demo && (
                  <HeroButton
                    title={demo.loading ? "Opening the demo…" : "Try the demo"}
                    onPress={demo.onPress}
                  />
                )}
              </View>
              {demo?.error && <ErrorText message={demo.error} />}
              <AppText variant="caption" color={colors.onGradient} style={{ opacity: 0.85 }}>
                {content.trialLine}
              </AppText>
            </View>
            <View style={{ flex: wide ? 6 : undefined }}>
              <Video {...content.video} />
            </View>
          </View>
        </View>
      </LinearGradient>

      {/* What it does, on the real screens. */}
      <View style={[column, { padding: spacing.xl, gap: spacing.xxxl, paddingTop: spacing.xxxl }]}>
        {content.features.map((feature, i) => (
          <View
            key={feature.title}
            style={{
              flexDirection: wide ? (i % 2 === 0 ? "row" : "row-reverse") : "column",
              alignItems: "center",
              gap: wide ? spacing.xxxl : spacing.lg,
            }}
          >
            <View style={{ flex: wide ? 1 : undefined, gap: spacing.sm, maxWidth: 480 }}>
              <AppText variant="h1" accessibilityRole="header">
                {feature.title}
              </AppText>
              <AppText color={colors.textMuted} style={{ fontSize: 17, lineHeight: 27 }}>
                {feature.body}
              </AppText>
            </View>
            <View style={{ flex: wide ? 1 : undefined, alignItems: "center" }}>
              <Phone image={feature.image} alt={feature.alt} />
            </View>
          </View>
        ))}
      </View>

      {/* Prices, stated plainly. */}
      <View style={[column, { padding: spacing.xl, gap: spacing.lg }]}>
        <AppText variant="h1" accessibilityRole="header" style={{ textAlign: "center" }}>
          Plans
        </AppText>
        <View
          style={{
            flexDirection: wide ? "row" : "column",
            gap: spacing.lg,
            justifyContent: "center",
            alignItems: wide ? "stretch" : "center",
          }}
        >
          {content.plans.map((plan) => (
            <PlanCard key={plan.name} plan={plan} />
          ))}
        </View>
        <AppText variant="caption" color={colors.textMuted} style={{ textAlign: "center" }}>
          {content.pricingNote}
        </AppText>
      </View>

      {/* One more chance to start, then the footer. */}
      <View style={[column, { padding: spacing.xl, alignItems: "center", gap: spacing.md }]}>
        <Pressable
          accessibilityRole="button"
          onPress={onStart}
          style={{
            backgroundColor: colors.primary,
            borderRadius: radii.button,
            paddingVertical: spacing.md,
            paddingHorizontal: spacing.xxl,
          }}
        >
          <AppText variant="bodyStrong" color={colors.onPrimary}>
            Start free
          </AppText>
        </Pressable>
        <AppText variant="caption" color={colors.textMuted}>
          {content.trialLine}
        </AppText>
      </View>
      <Footer otherApps={content.otherApps} legalBaseUrl={legalBaseUrl} />
    </ScrollView>
  );
}

/** A button on the gradient: solid white for the main step, an outline for the other. */
function HeroButton({
  title,
  onPress,
  solid = false,
}: {
  title: string;
  onPress: () => void;
  solid?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ hovered }: { pressed: boolean; hovered?: boolean }) => ({
        backgroundColor: solid ? colors.onGradient : "transparent",
        borderColor: colors.onGradient,
        borderWidth: 2,
        borderRadius: radii.button,
        paddingVertical: spacing.md,
        paddingHorizontal: spacing.xl,
        opacity: hovered ? 0.9 : 1,
      })}
    >
      <AppText variant="bodyStrong" color={solid ? colors.gradient[0] : colors.onGradient}>
        {title}
      </AppText>
    </Pressable>
  );
}

/**
 * The tour video: the browser's own player (keyboard and screen-reader
 * friendly), with a poster, loading nothing until it's played.
 */
function Video({ src, poster, label }: { src: string; poster: string; label: string }) {
  return (
    <View
      style={{
        width: "100%",
        aspectRatio: 16 / 9,
        borderRadius: radii.card,
        overflow: "hidden",
        backgroundColor: colors.surface,
        boxShadow: "0 18px 50px rgba(0,0,0,0.35)",
      }}
    >
      {/* A DOM element: this app is web-only (react-native-web renders through react-dom). */}
      {createElement("video", {
        src,
        poster,
        controls: true,
        preload: "none",
        playsInline: true,
        "aria-label": label,
        style: { width: "100%", height: "100%", display: "block", objectFit: "cover" },
      })}
    </View>
  );
}

/** A screenshot in a simple phone frame. */
function Phone({ image, alt }: { image: string; alt: string }) {
  return (
    <View
      style={{
        width: 260,
        borderRadius: 32,
        padding: 8,
        backgroundColor: colors.text,
        boxShadow: "0 16px 40px rgba(0,0,0,0.25)",
      }}
    >
      <Image
        source={{ uri: image }}
        accessibilityLabel={alt}
        style={{ width: 244, aspectRatio: 780 / 1688, borderRadius: 24 }}
        resizeMode="cover"
      />
    </View>
  );
}

function PlanCard({ plan }: { plan: LandingPlan }) {
  return (
    <Card
      style={{
        flex: 1,
        width: "100%",
        maxWidth: 360,
        gap: spacing.sm,
        borderWidth: 2,
        borderColor: plan.featured ? colors.primary : colors.border,
      }}
    >
      <AppText variant="h2">{plan.name}</AppText>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: spacing.xs }}>
        <AppText variant="display">{plan.price}</AppText>
        {plan.per && <AppText color={colors.textMuted}>{plan.per}</AppText>}
      </View>
      {plan.note && (
        <AppText variant="caption" color={colors.textMuted}>
          {plan.note}
        </AppText>
      )}
      <View style={{ gap: spacing.xs, marginTop: spacing.sm }}>
        {plan.features.map((f) => (
          <AppText key={f}>{`✓  ${f}`}</AppText>
        ))}
      </View>
    </Card>
  );
}

function Footer({
  otherApps,
  legalBaseUrl,
}: {
  otherApps: LandingContent["otherApps"];
  legalBaseUrl: string;
}) {
  const link = (label: string, url: string, children?: ReactNode) => (
    <Pressable key={url} accessibilityRole="link" onPress={() => void Linking.openURL(url)}>
      {children ?? (
        <AppText variant="bodyStrong" color={colors.primary}>
          {label}
        </AppText>
      )}
    </Pressable>
  );
  return (
    <View
      style={{
        borderTopWidth: 1,
        borderTopColor: colors.border,
        marginTop: spacing.xxl,
        padding: spacing.xl,
        gap: spacing.lg,
        alignItems: "center",
      }}
    >
      <AppText variant="caption" color={colors.textMuted}>
        Also from Trevana
      </AppText>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          gap: spacing.xl,
          justifyContent: "center",
        }}
      >
        {otherApps.map((a) =>
          link(
            a.name,
            a.url,
            <View style={{ alignItems: "center" }}>
              <AppText variant="bodyStrong" color={colors.primary}>
                {a.name}
              </AppText>
              <AppText variant="caption" color={colors.textMuted}>
                {a.line}
              </AppText>
            </View>,
          ),
        )}
      </View>
      <View style={{ flexDirection: "row", gap: spacing.xl }}>
        {link("Privacy", `${legalBaseUrl}/privacy`)}
        {link("Terms", `${legalBaseUrl}/terms`)}
      </View>
    </View>
  );
}
