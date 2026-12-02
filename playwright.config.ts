import { defineConfig, devices } from "@playwright/test";

// 3100, not 3000: other local projects often occupy 3000.
const PORT = 3100;

export default defineConfig({
  testDir: "./e2e",
  // macOS writes hidden "._" files on the exFAT drive; never treat them as tests.
  testIgnore: "**/._*",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run build && npm run start -- --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
  },
});
