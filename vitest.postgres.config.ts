import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "server-only": path.resolve(__dirname, "./node_modules/server-only/empty.js"),
    },
  },
  test: {
    server: { deps: { inline: ["next-auth"] } },
    include: ["tests/postgres/**/*.test.ts"],
    globalSetup: ["./tests/postgres/globalSetup.ts"],
    setupFiles: ["./tests/postgres/setup.ts"],
    maxWorkers: process.env.CI ? undefined : "50%",
    testTimeout: 30000,
  },
});
