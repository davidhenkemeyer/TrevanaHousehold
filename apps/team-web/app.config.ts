/**
 * Expo configuration for the Trevana Team web app (team.trevana.app), a
 * static single-page app (`export:web`). It talks to the same API as
 * Trevana Family (EXPO_PUBLIC_API_URL), with the same account.
 */
import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "Trevana Team",
  slug: "trevana-team",
  scheme: "trevanateam",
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
