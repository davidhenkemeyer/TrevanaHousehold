import { themeFor } from "@trevana/tokens";

/**
 * Trevana Team's theme: the Team palette (indigo on slate, light) on the
 * shared Trevana tokens. This is also `@trevana/app-theme` for the shared
 * components in @trevana/ui.
 */
export const appName = "Trevana Team";
export const theme = themeFor("team");
export const { colors, typography, spacing, radii, shadows, interaction } = theme;

/** Card shadow for both native (shadow* / elevation) and web (boxShadow). */
export const cardShadow = {
  shadowColor: shadows.card.shadowColor,
  shadowOffset: shadows.card.shadowOffset,
  shadowOpacity: shadows.card.shadowOpacity,
  shadowRadius: shadows.card.shadowRadius,
  elevation: shadows.card.elevation,
} as const;
