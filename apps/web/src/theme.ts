import { themeFor } from "@trevana/tokens";

/**
 * The app's theme: Trevana Family palette on the shared Trevana tokens. This is
 * also `@trevana/app-theme` for the shared components in @trevana/ui.
 */
export const appName = "Trevana Family";
export const theme = themeFor("family");
export const { colors, typography, spacing, radii, shadows, interaction } = theme;

/** Card shadow for both native (shadow* / elevation) and web (boxShadow). */
export const cardShadow = {
  shadowColor: shadows.card.shadowColor,
  shadowOffset: shadows.card.shadowOffset,
  shadowOpacity: shadows.card.shadowOpacity,
  shadowRadius: shadows.card.shadowRadius,
  elevation: shadows.card.elevation,
} as const;
