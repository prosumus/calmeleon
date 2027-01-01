import { defineConfig } from "vitest/config";

const unitTests = ["{apps,packages}/*/{app,src}/**/*.test.{ts,tsx}", "test/**/*.test.ts"];
const integrationTests = ["{apps,packages}/*/test/integration/**/*.test.ts"];

export default defineConfig({
  test: {
    projects: [
      { extends: true, test: { name: "unit", include: unitTests } },
      {
        extends: true,
        test: {
          name: "integration",
          include: integrationTests,
          testTimeout: 30_000,
          hookTimeout: 120_000,
        },
      },
    ],
  },
});
