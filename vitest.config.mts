import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          environment: "node",
          include: ["src/**/*.test.ts"],
          exclude: ["**/._*", "**/node_modules/**"],
        },
      },
      {
        extends: true,
        test: {
          name: "sql",
          // Runs the migrations on an in-process Postgres (PGlite). No network, no Supabase project.
          environment: "node",
          include: ["tests/sql/**/*.test.ts"],
          exclude: ["**/._*", "**/node_modules/**"],
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
      {
        extends: true,
        test: {
          name: "db",
          // Reads .env.local so the tests can reach the dev Supabase project.
          env: loadEnv("development", process.cwd(), ""),
          environment: "node",
          include: ["tests/db/**/*.test.ts"],
          exclude: ["**/._*", "**/node_modules/**"],
          // These tests share one hosted database, so run them one file at a time.
          fileParallelism: false,
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
