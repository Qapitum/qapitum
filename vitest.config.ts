import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@qapitum/config": path.resolve(__dirname, "packages/config/src/index.ts"),
      "@qapitum/crypto": path.resolve(__dirname, "packages/crypto/src/index.ts"),
      "@qapitum/sdk": path.resolve(__dirname, "packages/sdk/src/index.ts"),
      "@qapitum/ui": path.resolve(__dirname, "packages/ui/src/index.ts"),
    },
  },
  test: {
    include: [
      "packages/**/*.test.ts",
      "supabase/tests/**/*.test.ts",
      "tests/interoperability/**/*.test.ts",
    ],
    testTimeout: 60000,
    hookTimeout: 60000,
  },
});
