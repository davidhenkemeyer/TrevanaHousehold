/**
 * Expo configuration for the Trevana Family web app.
 *
 * Trevana Family ships as a web app only (an installable PWA at
 * https://trevana.app); there are no iOS or Android store builds. Expo Router
 * and react-native-web produce a static single-page app (`export:web`).
 *
 * The API address for the build comes from EXPO_PUBLIC_API_URL, set in the
 * static host's build settings (see docs/deploy.md).
 */
import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "Trevana",
  slug: "trevana-family",
  scheme: "trevanafamily",
  version: "0.1.0",
  orientation: "portrait",
  userInterfaceStyle: "light",
  // Generated from assets/brand by `pnpm --filter @trevana/web icons`.
  icon: "./assets/generated/icon.png",
  web: {
    bundler: "metro",
    output: "single",
    favicon: "./assets/generated/favicon.png",
  },
  plugins: ["expo-router", "expo-font"],
};

export default config;
