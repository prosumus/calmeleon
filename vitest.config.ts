import { defineConfig } from "vitest/config";

const unitTests = ["{apps,packages}/*/{app,src}/**/*.test.{ts,tsx}", "{scripts,test}/**/*.test.ts"];
const integrationTests = ["{apps,packages}/*/test/integration/**/*.test.ts"];

export default defineConfig({
  test: {
    coverage: {
      include: ["{apps,packages}/*/{app,src}/**/*.{ts,tsx}", "scripts/*.ts"],
      exclude: [
        "**/*.test.{ts,tsx}",
        // Run as processes of their own, where coverage does not see them. Keep them to wiring.
        "apps/worker/src/main.ts",
        "apps/worker/src/schema.ts",
        "apps/worker/src/backup.ts",
        "apps/worker/src/embed.ts",
        "apps/web/app/**/{layout,page,loading,error,not-found}.tsx",
        "scripts/check-licenses.ts",
      ],
      reporter: ["text", "html"],
      thresholds: {
        "packages/core/**": { lines: 90, branches: 90 },
        "{apps,scripts,packages/!(core)}/**": { lines: 80, branches: 80 },
      },
    },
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
      // Needs Helm.
      { extends: true, test: { name: "chart", include: ["deploy/test/chart.test.ts"] } },
      // Needs Docker, Helm, kind and kubectl, and the image calmeleon:test.
      {
        extends: true,
        test: {
          name: "deployment",
          include: ["deploy/test/deployment.test.ts"],
          testTimeout: 300_000,
          hookTimeout: 300_000,
        },
      },
    ],
  },
});
