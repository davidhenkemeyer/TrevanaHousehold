import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@trevana/app-theme": fileURLToPath(new URL("./src/defaultTheme.ts", import.meta.url)),
    },
  },
  test: { include: ["src/**/*.test.ts"] },
});
