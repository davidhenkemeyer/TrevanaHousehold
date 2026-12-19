/**
 * Trevana's shared app kit, used by every Trevana web app (Family, Team, Focus):
 * the UI building blocks, the API client, and the session manager. Pure code
 * (no React Native) imports `@trevana/ui/client` instead.
 *
 * Components take their colors and type from the app's own theme module,
 * `@trevana/app-theme`, which each app maps to its `src/theme.ts` (Metro in
 * metro.config.js, TypeScript and Vitest through path aliases). That keeps
 * theming a build-time choice: styles made when a file loads are already in
 * the right app's colors.
 */
export * from "./client";
export * from "./components/brand";
export * from "./components/Celebration";
export * from "./components/forms";
export * from "./components/icons";
export * from "./components/Landing";
export * from "./components/legal";
export * from "./components/PinPad";
export * from "./components/Screen";
export * from "./components/ui";
