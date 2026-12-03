// Metro (the bundler) for the Trevana Family web app. Expo's defaults, plus
// one name: `@trevana/app-theme` is this app's theme, which the shared
// components in @trevana/ui import (each Trevana app supplies its own).
/* eslint-disable @typescript-eslint/no-require-imports -- Metro loads this file as CommonJS. */
const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
const appTheme = path.resolve(__dirname, "src/theme.ts");
const resolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === "@trevana/app-theme") return { type: "sourceFile", filePath: appTheme };
  return (resolveRequest ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
