/**
 * Small pieces the Focus screens share: the progress bar, the pace line of
 * text, the streak, and the goal chart.
 */
import type { GoalProgressDto, StreakDto } from "@trevana/focus-contracts";
import type { Pace } from "@trevana/focus-domain";
import { AppText } from "@trevana/ui";
import { useState } from "react";
import { View } from "react-native";
import Svg, { Circle, Line, Path } from "react-native-svg";
import { colors, radii, spacing } from "../theme";
import { chartGeometry } from "./chart";

const PACE_COLORS: Record<Pace, string> = {
  AHEAD: colors.success,
  DONE: colors.success,
  ON_TRACK: colors.info,
  BEHIND: colors.attention,
  NOT_STARTED: colors.textMuted,
};

/** The share of the goal done, as a bar. */
export function ProgressBar({ percent, pace }: { percent: number; pace: Pace }) {
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={`${percent}% of the way`}
      aria-valuenow={percent}
      style={{
        height: 10,
        borderRadius: radii.pill,
        backgroundColor: colors.border,
        overflow: "hidden",
      }}
    >
      <View
        style={{
          width: `${Math.max(2, percent)}%`,
          height: "100%",
          borderRadius: radii.pill,
          backgroundColor: PACE_COLORS[pace],
        }}
      />
    </View>
  );
}

/** "● 2 workouts behind this week", colored by pace. */
export function PaceText({ pace, text }: { pace: Pace; text: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: PACE_COLORS[pace] }} />
      <AppText variant="caption" color={colors.text}>
        {text}
      </AppText>
    </View>
  );
}

/** "🔥 12" with the best and the freezes, for a goal or the whole day. */
export function StreakText({ streak, label }: { streak: StreakDto; label?: string }) {
  const freezes =
    streak.freezes > 0 ? ` · ${streak.freezes} ${streak.freezes === 1 ? "freeze" : "freezes"}` : "";
  return (
    <AppText variant="caption" color={colors.textMuted}>
      {`🔥 ${streak.current} ${streak.current === 1 ? "day" : "days"}${label ? ` ${label}` : ""}${freezes}`}
    </AppText>
  );
}

/** The logged values against the pace line. */
export function GoalChart({ progress }: { progress: GoalProgressDto }) {
  const [width, setWidth] = useState(0);
  const height = 140;
  const geometry = width > 0 ? chartGeometry(progress, width, height, 10) : null;
  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ minHeight: 40, gap: spacing.xs }}
      accessibilityLabel={`Chart: ${progress.summary}`}
    >
      {geometry && (
        <Svg width={width} height={height}>
          {geometry.pace && (
            <Line
              {...geometry.pace}
              stroke={colors.textMuted}
              strokeWidth={2}
              strokeDasharray="6 6"
            />
          )}
          {geometry.line !== "" && (
            <Path d={geometry.line} stroke={colors.primary} strokeWidth={3} fill="none" />
          )}
          {geometry.dots.map((d, i) => (
            <Circle key={i} cx={d.x} cy={d.y} r={4} fill={colors.primary} />
          ))}
        </Svg>
      )}
      {!geometry && width > 0 && (
        <AppText color={colors.textMuted}>Your chart fills in as the days go by.</AppText>
      )}
      {geometry?.pace && (
        <AppText variant="caption" color={colors.textMuted}>
          The dashed line is the pace that reaches your target on time.
        </AppText>
      )}
    </View>
  );
}
