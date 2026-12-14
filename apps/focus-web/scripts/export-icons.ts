/**
 * Renders the brand SVGs in assets/brand/trevana-focus to the PNGs the Focus
 * web app needs, and writes the web app manifest with the brand colors from
 * @trevana/tokens. Run after changing an icon or the palette:
 * `pnpm --filter @trevana/focus-web icons`. The outputs are committed, so builds
 * don't need this step.
 *
 *   icons/icon-{192,512}.png      "any": the rounded icon, for browsers and desktops
 *   icons/maskable-{192,512}.png  "maskable": full bleed; Android crops it to its
 *                                 own shape (the artwork sits inside the safe circle)
 *   icons/apple-touch-icon.png    iPhone and iPad home screen (iOS rounds it itself)
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import { themeFor } from "@trevana/tokens";

const brandDir = fileURLToPath(new URL("../../../assets/brand/trevana-focus/", import.meta.url));
const generatedDir = fileURLToPath(new URL("../assets/generated/", import.meta.url));
const publicDir = fileURLToPath(new URL("../public/", import.meta.url));
mkdirSync(generatedDir, { recursive: true });
mkdirSync(`${publicDir}icons`, { recursive: true });

const outputs = [
  { source: "icon-preview.svg", file: `${generatedDir}favicon.png`, size: 48 },
  { source: "icon-preview.svg", file: `${publicDir}icons/icon-192.png`, size: 192 },
  { source: "icon-preview.svg", file: `${publicDir}icons/icon-512.png`, size: 512 },
  { source: "icon.svg", file: `${publicDir}icons/maskable-192.png`, size: 192 },
  { source: "icon.svg", file: `${publicDir}icons/maskable-512.png`, size: 512 },
  { source: "icon.svg", file: `${publicDir}icons/apple-touch-icon.png`, size: 180 },
] as const;

for (const { source, file, size } of outputs) {
  const svg = readFileSync(brandDir + source, "utf8");
  const png = new Resvg(svg, { fitTo: { mode: "width", value: size } }).render().asPng();
  writeFileSync(file, png);
  console.log(`${relative(process.cwd(), file)} (${size}x${size}) from ${source}`);
}

const { colors } = themeFor("focus");
const manifest = {
  name: "Trevana Focus",
  short_name: "Focus",
  description: "Personal goals with a plan that fits your life.",
  id: "/",
  start_url: "/",
  scope: "/",
  display: "standalone",
  orientation: "portrait",
  background_color: colors.background,
  // The browser bar: the background on a dark theme, the accent on a light one.
  theme_color: colors.dark ? colors.background : colors.primary,
  icons: [
    { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
    { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
};
writeFileSync(`${publicDir}manifest.webmanifest`, `${JSON.stringify(manifest, null, 2)}\n`);
console.log("public/manifest.webmanifest");
