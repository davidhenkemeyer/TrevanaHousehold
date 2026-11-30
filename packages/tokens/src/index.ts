/**
 * @trevana/tokens: the Trevana design system's tokens (Branding Suite §7).
 *
 * Shared by every Trevana app. Each app picks its accent palette through
 * `themeFor(app)`; components read semantic roles (`colors.primary`,
 * `colors.textMuted`, ...) and never hard-code hex values.
 */

/** Core neutral palette shared by the whole suite (§7.1). */
export const neutrals = {
  slate900: "#0F172A", // primary text, dark surfaces
  slate700: "#334155", // secondary text, muted labels
  slate100: "#F1F5F9", // surface backgrounds, container fills
  white: "#FFFFFF", // card bodies, primary containers
  border: "#E2E8F0", // card borders (§7.4)
} as const;

/**
 * Per-app accent palettes (§7.1). Trevana Family uses "Starlight" (chosen
 * November 2026): dark by default, a night-sky indigo with sunflower gold
 * buttons, so finishing a chore feels like collecting a reward.
 */
export const accents = {
  family: {
    gold: "#FFC53D", // Sunflower Gold: buttons, active tabs
    mint: "#4ADE9B", // Mint: done, approved
    periwinkle: "#7AA2FF", // Periwinkle: links, waiting for review
    coral: "#FF8A5C", // Coral: late, rework
    indigo: "#3B3FA8", // Night Indigo: headers, the icon
    amberGlow: "#F7A928", // the icon gradient's warm end
  },
  team: {
    slate: "#1E293B", // Deep Slate
    indigo: "#4F46E5", // Electric Indigo
    cyan: "#06B6D4", // Cyan Accent
  },
  focus: {
    violet: "#7C3AED", // Zen Violet
    teal: "#0D9488", // Calming Teal
    coral: "#F43F5E", // Coral Energy
  },
} as const;

export type TrevanaApp = keyof typeof accents;

/** The night-sky neutrals behind Trevana Family's dark theme. */
export const night = {
  background: "#121527",
  surface: "#1C2038",
  border: "#2C3252",
  text: "#EEF0FA",
  textMuted: "#A9AFCB",
  ink: "#1A1400", // text on gold
} as const;

/**
 * Font families. Loaded by each app; these are the names it registers them
 * under. Headings use Unbounded (wide, game-title feel); everything else uses
 * DM Sans.
 */
export const fonts = {
  regular: "DMSans_400Regular",
  medium: "DMSans_500Medium",
  semiBold: "DMSans_600SemiBold",
  bold: "DMSans_700Bold",
  headingSemiBold: "Unbounded_600SemiBold",
  headingBold: "Unbounded_700Bold",
  mono: "RobotoMono_500Medium",
} as const;

/** Type scale (§7.2), in px. Line heights are absolute px for React Native. */
export const typography = {
  // Unbounded is wide, so headings are a step smaller than a narrow face would be.
  display: { fontSize: 30, lineHeight: 38, fontFamily: fonts.headingBold },
  h1: { fontSize: 22, lineHeight: 29, fontFamily: fonts.headingBold },
  h2: { fontSize: 18, lineHeight: 24, fontFamily: fonts.headingSemiBold },
  body: { fontSize: 16, lineHeight: 24, fontFamily: fonts.regular },
  bodyStrong: { fontSize: 16, lineHeight: 24, fontFamily: fonts.semiBold },
  caption: { fontSize: 12, lineHeight: 17, fontFamily: fonts.medium },
  /** Badges, chips, checklist counters (§7.4: 0.75rem monospace). */
  mono: { fontSize: 12, lineHeight: 16, fontFamily: fonts.mono },
} as const;

/** 4 px base spacing scale. */
export const spacing = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

/** Corner radii (§7.4). */
export const radii = { button: 8, card: 12, pill: 9999 } as const;

/** Card shadow (§7.4: 0 4px 6px -1px rgba(0,0,0,0.1)), in React Native terms plus CSS for web. */
export const shadows = {
  card: {
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 3,
    css: "0 4px 6px -1px rgba(0, 0, 0, 0.1)",
  },
} as const;

/** Interaction states (§7.4). */
export const interaction = {
  pressedScale: 0.98,
  hoverBrightness: 1.05,
  focusRingWidth: 2,
  focusRingOffset: 2,
  ghostOverlayOpacity: 0.1,
  buttonBorderWidth: 1.5,
} as const;

/** Semantic colors components use. */
export interface ThemeColors {
  /** Main accent: primary buttons, focus rings, active tabs. */
  primary: string;
  /** Text and icons on top of `primary`. */
  onPrimary: string;
  /** Positive outcomes: done, approved, progress. */
  success: string;
  /** Informational accents: links, "waiting for review". */
  info: string;
  /** Needs attention: late, rework (from the app's warm accent). */
  attention: string;
  /** Destructive actions and errors. */
  danger: string;
  background: string;
  surface: string;
  border: string;
  text: string;
  textMuted: string;
  /** Two-stop gradient (135°) behind screen headers. */
  gradient: readonly [string, string];
  /** Text and icons on top of `gradient` (headers). */
  onGradient: string;
  /** Whether the theme is dark (status bar, browser chrome). */
  dark: boolean;
}

export interface Theme {
  app: TrevanaApp;
  colors: ThemeColors;
  typography: typeof typography;
  spacing: typeof spacing;
  radii: typeof radii;
  shadows: typeof shadows;
  interaction: typeof interaction;
}

const DANGER = "#DC2626";

const appColors: Record<TrevanaApp, ThemeColors> = {
  family: {
    primary: accents.family.gold,
    onPrimary: night.ink,
    success: accents.family.mint,
    info: accents.family.periwinkle,
    attention: accents.family.coral,
    danger: "#FF6B6B",
    background: night.background,
    surface: night.surface,
    border: night.border,
    text: night.text,
    textMuted: night.textMuted,
    gradient: [accents.family.indigo, night.surface],
    onGradient: neutrals.white,
    dark: true,
  },
  team: {
    primary: accents.team.indigo,
    onPrimary: neutrals.white,
    success: "#059669",
    info: accents.team.cyan,
    attention: "#D97706",
    danger: DANGER,
    background: neutrals.slate100,
    surface: neutrals.white,
    border: neutrals.border,
    text: neutrals.slate900,
    textMuted: neutrals.slate700,
    gradient: [accents.team.slate, accents.team.indigo],
    onGradient: neutrals.white,
    dark: false,
  },
  focus: {
    primary: accents.focus.violet,
    onPrimary: neutrals.white,
    success: accents.focus.teal,
    info: accents.focus.teal,
    attention: accents.focus.coral,
    danger: DANGER,
    background: neutrals.slate100,
    surface: neutrals.white,
    border: neutrals.border,
    text: neutrals.slate900,
    textMuted: neutrals.slate700,
    gradient: [accents.focus.violet, accents.focus.teal],
    onGradient: neutrals.white,
    dark: false,
  },
};

export function themeFor(app: TrevanaApp): Theme {
  return {
    app,
    colors: appColors[app],
    typography,
    spacing,
    radii,
    shadows,
    interaction,
  };
}
