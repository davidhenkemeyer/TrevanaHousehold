/** Pieces the Sprints and Workload screens share: the capacity bar, the burndown chart, and the Pro note. */
import type { BurndownPoint } from "@trevana/team-contracts";
import { formatMinutes } from "@trevana/team-domain";
import { AppText, Card } from "@trevana/ui";
import { useState } from "react";
import { View } from "react-native";
import Svg, { Line, Path } from "react-native-svg";
import { colors, radii, spacing } from "../theme";
import { burndownGeometry } from "./sprints";

/** A bar filled to `percent`, amber when over. */
export function CapacityBar({
  percent,
  over,
  label,
}: {
  percent: number;
  over: boolean;
  label: string;
}) {
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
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
          width: `${percent === 0 ? 0 : Math.max(3, percent)}%`,
          height: "100%",
          borderRadius: radii.pill,
          backgroundColor: over ? colors.attention : colors.primary,
        }}
      />
    </View>
  );
}

/** The team's remaining hours, day by day, against the straight line to zero. */
export function BurndownChart({ points }: { points: readonly BurndownPoint[] }) {
  const [width, setWidth] = useState(0);
  const height = 160;
  const geometry = width > 0 ? burndownGeometry(points, width, height, 10) : null;
  const latest = [...points].reverse().find((p) => p.remainingMinutes !== null);
  const summary = latest
    ? `${formatMinutes(latest.remainingMinutes!)} of work left`
    : "The chart starts with the sprint.";
  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ gap: spacing.xs }}
      accessibilityLabel={`Burndown: ${summary}`}
    >
      {geometry && (
        <Svg width={width} height={height}>
          <Line
            {...geometry.ideal}
            stroke={colors.textMuted}
            strokeWidth={2}
            strokeDasharray="6 6"
          />
          {geometry.line !== "" && (
            <Path d={geometry.line} stroke={colors.primary} strokeWidth={3} fill="none" />
          )}
        </Svg>
      )}
      <AppText variant="caption" color={colors.textMuted}>
        {`${summary}. The dashed line is a steady pace to zero by the last day.`}
      </AppText>
    </View>
  );
}

/** Shown in place of a Pro feature on Free. */
export function ProNote({ feature }: { feature: string }) {
  return (
    <Card style={{ gap: spacing.xs }}>
      <AppText variant="bodyStrong">{`${feature} is part of Trevana Team Pro.`}</AppText>
      <AppText color={colors.textMuted}>
        Nothing you set up is lost: it comes back when the workspace has Pro again.
      </AppText>
    </Card>
  );
}
