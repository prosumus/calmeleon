import eslint from "@eslint/js";
import next from "@next/eslint-plugin-next";
import prettier from "eslint-config-prettier";
import boundaries from "eslint-plugin-boundaries";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

/** npm packages that packages/core may use. All of them only compute: no I/O, no clock. */
const pureLibraries = ["@marcbachmann/cel-js", "fuzzball", "ical.js", "re2js", "yaml", "zod"];

const prismaPackages = ["prisma", "prisma/**", "@prisma/*", "@prisma/*/**"];

/** An import by package name, including its subpaths. */
const withSubpaths = (names: string[]) => names.flatMap((name) => [name, `${name}/**`]);

const tests = ["**/*.test.{ts,tsx}", "**/test/**/*.{ts,tsx}"];

export default defineConfig(
  globalIgnores([
    "**/node_modules/",
    "**/dist/",
    "**/.next/",
    "**/coverage/",
    "**/next-env.d.ts",
    // Written by the Prisma CLI
    "packages/db/migrations/",
    "packages/db/prisma/",
  ]),

  eslint.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },

  {
    name: "calmeleon/boundaries",
    files: ["{apps,packages}/**/*.{ts,tsx}"],
    plugins: { boundaries },
    settings: {
      "import/resolver": {
        typescript: { project: "{apps,packages}/*/tsconfig.json", noWarnOnMultipleProjects: true },
      },
      "boundaries/elements": [
        { type: "app", pattern: "apps/*" },
        { type: "core", pattern: "packages/core" },
        { type: "db", pattern: "packages/db" },
        { type: "ml", pattern: "packages/ml" },
      ],
      "boundaries/files": tests.map((pattern) => ({ pattern, category: "test" })),
    },
    rules: {
      "boundaries/no-unknown-files": "error",
      "boundaries/dependencies": [
        "error",
        {
          default: "disallow",
          checkAllOrigins: true,
          policies: [
            { allow: { to: { module: { origin: ["external", "core"] } } } },
            {
              from: { element: { type: ["app", "db", "ml"] } },
              allow: { to: { element: { type: "core" } } },
            },
            {
              from: { element: { type: "app" } },
              allow: { to: { element: { type: ["db", "ml"] } } },
            },
            {
              from: { element: { type: "core" } },
              disallow: { to: { module: { origin: ["external", "core"] } } },
              message:
                "packages/core is pure. Libraries that only compute can be added to pureLibraries in eslint.config.ts.",
            },
            {
              from: { element: { type: "core" } },
              allow: {
                to: { module: { origin: "external", source: withSubpaths(pureLibraries) } },
              },
            },
            {
              from: { element: { type: "core" }, file: { categories: "test" } },
              allow: { to: { module: { origin: ["external", "core"] } } },
            },
            // The last matching policy wins, so this one also covers the tests above.
            {
              from: { element: { type: ["app", "core", "ml"] } },
              disallow: { to: { module: { origin: "external", source: prismaPackages } } },
              message: "Only packages/db may import Prisma.",
            },
          ],
        },
      ],
    },
  },
  {
    name: "calmeleon/core-is-pure",
    files: ["packages/core/**/*.ts"],
    ignores: tests,
    rules: {
      "no-restricted-globals": ["error", "fetch", "process", "performance"],
      "no-restricted-properties": [
        "error",
        { object: "Date", property: "now", message: "Pass the time in as a parameter." },
        { object: "Temporal", property: "Now", message: "Pass the time in as a parameter." },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector:
            ":matches(NewExpression[arguments.length=0], CallExpression)[callee.name='Date']",
          message: "Pass the time in as a parameter.",
        },
      ],
    },
  },

  {
    name: "calmeleon/web",
    files: ["apps/web/**/*.{ts,tsx}"],
    extends: [next.configs["core-web-vitals"], reactHooks.configs.flat["recommended-latest"]],
    settings: { next: { rootDir: "apps/web" } },
  },

  prettier,
);
