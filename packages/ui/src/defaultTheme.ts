/**
 * Stands in for an app's theme (`@trevana/app-theme`) when this package is
 * type-checked or tested on its own. Apps map that name to their src/theme.ts,
 * which must export the same names.
 */
import { themeFor } from "@trevana/tokens";

export const appName = "Trevana";
export const theme = themeFor("family");
export const { colors, typography, spacing, radii, shadows, interaction } = theme;

export const cardShadow = {
  shadowColor: shadows.card.shadowColor,
  shadowOffset: shadows.card.shadowOffset,
  shadowOpacity: shadows.card.shadowOpacity,
  shadowRadius: shadows.card.shadowRadius,
  elevation: shadows.card.elevation,
} as const;
