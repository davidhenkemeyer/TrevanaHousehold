/**
 * Trevana Team smoke test: drives the exported Team web app in the installed
 * Microsoft Edge. Needs the API on :3000 and the Team app on :8082
 * (`pnpm --filter @trevana/team-web serve` after `export:web`).
 */
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./e2e/output/results",
  timeout: 60_000,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:8082",
    channel: "msedge",
    viewport: { width: 1280, height: 900 }, // a desktop browser, where office teams mostly work
    trace: "retain-on-failure",
  },
});
