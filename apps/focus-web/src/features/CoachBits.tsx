/**
 * Pieces of the coach shown on more than one screen: the disclaimer and the
 * coach's advice on a goal.
 */
import type { RecommendationDto } from "@trevana/focus-contracts";
import { AppText } from "@trevana/ui";
import { View } from "react-native";
import { colors, spacing } from "../theme";

export const COACH_DISCLAIMER =
  "Your coach helps you plan. It isn't a doctor, dietitian, or financial adviser.";

/** The coach's advice: the approach, why it fits, and what matters most. */
export function AdviceText({ advice }: { advice: RecommendationDto }) {
  return (
    <View style={{ gap: spacing.xs }}>
      <AppText>{advice.approach}</AppText>
      <AppText color={colors.textMuted}>{advice.why}</AppText>
      {advice.keyActions.map((a) => (
        <AppText key={a}>{`→ ${a}`}</AppText>
      ))}
    </View>
  );
}
