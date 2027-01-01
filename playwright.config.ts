import { defineConfig, devices } from "@playwright/test";

const port = 3100;
const ci = Boolean(process.env["CI"]);

// Runs against the production build: `pnpm test:e2e` builds first.
export default defineConfig({
  testDir: "apps/web/test/e2e",
  outputDir: "coverage/e2e",
  forbidOnly: ci,
  reporter: ci ? [["list"], ["github"]] : "list",
  use: { baseURL: `http://127.0.0.1:${port}`, locale: "de-DE", trace: "retain-on-failure" },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: { executablePath: process.env["PLAYWRIGHT_CHROMIUM_PATH"] },
      },
    },
  ],
  webServer: {
    command: "node apps/web/.next/standalone/apps/web/server.js",
    url: `http://127.0.0.1:${port}/api/health`,
    env: { HOSTNAME: "127.0.0.1", PORT: String(port) },
  },
});
