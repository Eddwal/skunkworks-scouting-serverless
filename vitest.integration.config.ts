import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

/**
 * Store tests against the Firestore emulator (start it with
 * `firebase emulators:start --only firestore`). Each run uses its own
 * demo project id, so it never touches other emulator data.
 */
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL(".", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/integration/**/*.int.test.ts"],
    testTimeout: 30000,
    env: { FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080" },
  },
})
