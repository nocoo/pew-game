import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    allowOnly: false,
    passWithNoTests: false,
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "json-summary"],
      include: ["src/**/*.ts", "worker/**/*.ts"],
      exclude: [
        "src/**/*.tsx",
        "src/**/*.d.ts",
        "src/__tests__/**",
        // Pure types and version constant
        "src/game/types.ts",
        "src/lib/version.ts",
        // Canvas / DOM browser-only modules covered by Playwright E2E
        "src/game/engine.ts",
        "src/game/input.ts",
        "src/game/sprites.ts",
      ],
      thresholds: {
        statements: 90,
        lines: 90,
        functions: 90,
        branches: 85,
      },
    },
  },
});
