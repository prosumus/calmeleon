import { defineConfig, devices } from "@playwright/test";

const port = 3100;
const chromium = {
  ...devices["Desktop Chrome"],
  launchOptions: { executablePath: process.env["PLAYWRIGHT_CHROMIUM_PATH"] },
};
const ci = Boolean(process.env["CI"]);

// Runs against the production build: `pnpm test:e2e` builds first. The server comes with an empty
// PostgreSQL in Docker, and the first test sets up the user "admin".
export default defineConfig({
  testDir: "apps/web/test/e2e",
  outputDir: "coverage/e2e",
  forbidOnly: ci,
  reporter: ci ? [["list"], ["github"]] : "list",
  use: { baseURL: `http://127.0.0.1:${port}`, locale: "de-DE", trace: "retain-on-failure" },
  projects: [
    { name: "setup", testMatch: "set-up.ts", use: chromium },
    { name: "chromium", dependencies: ["setup"], use: chromium },
  ],
  webServer: {
    command: `node apps/web/test/e2e/start-server.ts ${port}`,
    url: `http://127.0.0.1:${port}/api/health`,
    timeout: 120_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 20_000 }, // Time to remove the container.
  },
});
