import { configDefaults, defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    // Several sessions share one Mac. Vitest's default, all cores but one, overloaded it.
    maxWorkers: process.env.CI ? undefined : "50%",
    server: { deps: { inline: ["next-auth"] } },
    exclude: [...configDefaults.exclude, "tests/postgres/**", ".claude/worktrees/**"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "server-only": path.resolve(__dirname, "./node_modules/server-only/empty.js"),
    },
  },
});
