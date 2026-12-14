/**
 * Brand pieces: the gradient header, the Trevana "T" mark (labelled with the
 * app's name, from its theme), and the progress ring
 * (the app icon's co-op ring, reused to show the day's progress).
 */
import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { View } from "react-native";
import Svg, { Circle, G, Path, Rect } from "react-native-svg";
import { appName, colors, spacing, theme } from "@trevana/app-theme";
import { AppText } from "./ui";

export function GradientHeader({ children }: { children: ReactNode }) {
  return (
    <LinearGradient
      colors={colors.gradient}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }} // 135°, as in the icon
      style={{ padding: spacing.xl, paddingTop: spacing.xxl, gap: spacing.sm }}
    >
      {children}
    </LinearGradient>
  );
}

/** The signed-out screens' header: mark, app name, and a line of context. */
export function BrandHeader({ subtitle }: { subtitle: string }) {
  return (
    <GradientHeader>
      <TrevanaMark size={64} />
      <AppText variant="display" color={colors.onGradient} accessibilityRole="header">
        {appName}
      </AppText>
      <AppText color={colors.onGradient}>{subtitle}</AppText>
    </GradientHeader>
  );
}

/**
 * The app's mark, in white (for use on the gradient): Trevana Family's "T" in
 * a gear, or Trevana Team's "T" drawn as a task board (assets/brand/<app>).
 */
export function TrevanaMark({ size = 56 }: { size?: number }) {
  if (theme.app === "team") return <TeamMark size={size} />;
  if (theme.app === "focus") return <FocusMark size={size} />;
  return <FamilyMark size={size} />;
}

/** Trevana Focus: the "T" as the bullseye of a target. */
function FocusMark({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="136 136 240 240" accessibilityLabel={appName}>
      <Circle cx={256} cy={256} r={110} fill="none" stroke="#FFFFFF" strokeWidth={20} />
      <Circle
        cx={256}
        cy={256}
        r={66}
        fill="#FFFFFF"
        fillOpacity={0.14}
        stroke="#FFFFFF"
        strokeOpacity={0.45}
        strokeWidth={14}
      />
      <Rect x={210} y={214} width={92} height={26} rx={6} fill="#FFFFFF" />
      <Rect x={243} y={214} width={26} height={86} rx={6} fill="#FFFFFF" />
    </Svg>
  );
}

/** Trevana Team: the crossbar is the board's top; the columns are to do, in progress, done. */
function TeamMark({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="112 112 288 288" accessibilityLabel={appName}>
      <Rect x={136} y={136} width={240} height={44} rx={12} fill="#FFFFFF" />
      <Rect x={136} y={204} width={64} height={124} rx={12} fill="#FFFFFF" fillOpacity={0.38} />
      <Rect x={224} y={204} width={64} height={172} rx={12} fill="#FFFFFF" />
      <Rect x={312} y={204} width={64} height={76} rx={12} fill={colors.info} />
      <Circle cx={344} cy={340} r={40} fill={colors.info} />
      <Path
        d="M325 341 L339 355 L364 327"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth={12}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function FamilyMark({ size }: { size: number }) {
  const teeth = [0, 45, 90, 135, 180, 225, 270, 315];
  return (
    <Svg width={size} height={size} viewBox="0 0 512 512" accessibilityLabel={appName}>
      <G fill="#FFFFFF">
        {teeth.map((angle) => (
          <Rect
            key={angle}
            x={241}
            y={130}
            width={30}
            height={36}
            rx={7}
            rotation={angle}
            origin="256, 256"
          />
        ))}
      </G>
      <Circle
        cx={256}
        cy={256}
        r={100}
        fill="#FFFFFF"
        fillOpacity={0.14}
        stroke="#FFFFFF"
        strokeWidth={20}
      />
      <G fill="#FFFFFF">
        <Rect x={200} y={206} width={112} height={28} rx={6} />
        <Rect x={242} y={206} width={28} height={100} rx={6} />
      </G>
    </Svg>
  );
}

/** Progress ring with a count in the middle, e.g. 2 of 5 chores done. */
export function ProgressRing({
  done,
  total,
  size = 72,
  color = "#FFFFFF",
}: {
  done: number;
  total: number;
  size?: number;
  color?: string;
}) {
  const stroke = 8;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const fraction = total === 0 ? 0 : Math.min(1, done / total);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={`${done} of ${total} done`}
      style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}
    >
      <Svg width={size} height={size} style={{ position: "absolute" }}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeOpacity={0.3}
          strokeWidth={stroke}
          fill="none"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circumference * fraction} ${circumference}`}
          rotation={-90}
          origin={`${size / 2}, ${size / 2}`}
        />
      </Svg>
      <AppText variant="mono" color={color}>
        {`${done}/${total}`}
      </AppText>
    </View>
  );
}
