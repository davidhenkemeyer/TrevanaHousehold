/**
 * Expo configuration for the Trevana Focus web app (focus.trevana.app), a
 * static single-page app (`export:web`). It talks to the same API as
 * the other Trevana apps (EXPO_PUBLIC_API_URL), with the same account.
 */
import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "Trevana Focus",
  slug: "trevana-focus",
  scheme: "trevanafocus",
  version: "0.1.0",
  orientation: "default",
  userInterfaceStyle: "light",
  web: {
    bundler: "metro",
    output: "single",
    favicon: "./assets/generated/favicon.png",
  },
  plugins: ["expo-router", "expo-font"],
};

export default config;
