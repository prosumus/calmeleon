import eslint from "@eslint/js";
import next from "@next/eslint-plugin-next";
import prettier from "eslint-config-prettier";
import boundaries from "eslint-plugin-boundaries";
import i18next from "eslint-plugin-i18next";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

/** npm packages that packages/core may use. All of them only compute: no I/O, no clock. */
const pureLibraries = [
  "@casl/ability",
  "@marcbachmann/cel-js",
  "fuzzball",
  "ical.js",
  "re2js",
  "rrule-temporal",
  "timezones-ical-library",
  "windows-iana",
  "yaml",
  "zod",
];

const prismaPackages = ["prisma", "prisma/**", "@prisma/*", "@prisma/*/**"];

/** An import by package name, including its subpaths. */
const withSubpaths = (names: string[]) => names.flatMap((name) => [name, `${name}/**`]);

/** JSX attributes whose value people see or hear. */
const textAttributes = [
  "alt",
  "aria-(label|description|roledescription|valuetext|placeholder)",
  "description",
  "errorMessage",
  "label",
  "placeholder",
  "title",
];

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
        { type: "pipeline", pattern: "packages/pipeline" },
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
              from: { element: { type: ["app", "db", "ml", "pipeline"] } },
              allow: { to: { element: { type: "core" } } },
            },
            {
              from: { element: { type: "app" } },
              allow: { to: { element: { type: ["db", "ml", "pipeline"] } } },
            },
            {
              from: { element: { type: "pipeline" } },
              allow: { to: { element: { type: "db" } } },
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
              from: { element: { type: ["app", "core", "ml", "pipeline"] } },
              disallow: { to: { module: { origin: "external", source: prismaPackages } } },
              message: "Only packages/db may import Prisma.",
            },
          ],
        },
      ],
    },
  },
  {
    // A static import would load it before its reports to Microsoft are switched off.
    name: "calmeleon/no-telemetry",
    files: ["**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        { name: "onnxruntime-node", message: "Use openEmbedder from @calmeleon/ml/embedder." },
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
  {
    name: "calmeleon/ui-texts",
    files: ["apps/web/**/*.{ts,tsx}"],
    ignores: tests,
    plugins: { i18next },
    rules: {
      "i18next/no-literal-string": [
        "error",
        {
          mode: "jsx-only",
          "jsx-attributes": { include: textAttributes },
          "should-validate-template": true,
          message: "UI texts belong in apps/web/messages/de.json.",
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "ExportNamedDeclaration VariableDeclarator[id.name='metadata']",
          message: "Export generateMetadata and take the texts from apps/web/messages/de.json.",
        },
        {
          selector: "MemberExpression[property.name=/^toLocale(Date|Time)?String$/]",
          message: "Use the formatter of next-intl and the formats in src/i18n/formats.ts.",
        },
        {
          selector: "MemberExpression[object.name='Intl']",
          message: "Use the formatter of next-intl and the formats in src/i18n/formats.ts.",
        },
      ],
    },
  },

  prettier,
);
