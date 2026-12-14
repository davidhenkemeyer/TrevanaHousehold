import { themeFor } from "@trevana/tokens";

/**
 * Trevana Focus's theme: the Focus palette (Zen Violet and Calming Teal,
 * light) on the shared Trevana tokens. This is also `@trevana/app-theme` for
 * the shared components in @trevana/ui.
 */
export const appName = "Trevana Focus";
export const theme = themeFor("focus");
export const { colors, typography, spacing, radii, shadows, interaction } = theme;

/** Card shadow for both native (shadow* / elevation) and web (boxShadow). */
export const cardShadow = {
  shadowColor: shadows.card.shadowColor,
  shadowOffset: shadows.card.shadowOffset,
  shadowOpacity: shadows.card.shadowOpacity,
  shadowRadius: shadows.card.shadowRadius,
  elevation: shadows.card.elevation,
} as const;
