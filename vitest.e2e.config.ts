import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

// Drives a production build in Chromium. Needs the Firebase emulators running;
// see tests/e2e/harness.ts.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL(".", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/e2e/**/*.e2e.test.ts"],
    fileParallelism: false,
    testTimeout: 180_000,
    hookTimeout: 180_000,
  },
})
