/**
 * Trevana Focus smoke test: drives the exported Focus web app in the installed
 * Microsoft Edge. Needs the API on :3000 and the Focus app on :8083
 * (`pnpm --filter @trevana/focus-web serve` after `export:web`).
 */
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./e2e/output/results",
  timeout: 60_000,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:8083",
    channel: "msedge",
    viewport: { width: 390, height: 844 }, // a phone, where people mostly check in
    trace: "retain-on-failure",
  },
});
