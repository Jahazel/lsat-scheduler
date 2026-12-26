import { configDefaults, defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    // Threads start faster than Vitest's default, one process for each file.
    pool: "threads",
    // Several sessions share one Mac. Vitest's default, all cores but one, overloaded it.
    maxWorkers: process.env.CI ? undefined : "50%",
    server: { deps: { inline: ["next-auth"] } },
    // .claude/ holds agent worktrees and a link to .agents/skills/verify, whose tests already run from there.
    exclude: [...configDefaults.exclude, "tests/postgres/**", ".claude/**"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "server-only": path.resolve(__dirname, "./node_modules/server-only/empty.js"),
    },
  },
});
