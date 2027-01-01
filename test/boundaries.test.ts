import { fileURLToPath } from "node:url";

import { ESLint } from "eslint";
import { beforeAll, expect, test } from "vitest";

// Lints code as if it stood in an existing file, to prove that the boundaries in
// eslint.config.ts are enforced and not just configured.
const core = "packages/core/src/index.ts";
const coreTest = "packages/core/src/time-zone.test.ts";
const db = "packages/db/src/index.ts";
const pipeline = "packages/pipeline/src/index.ts";
const web = "apps/web/app/page.tsx";
const worker = "apps/worker/src/worker.ts";

const boundaryRules = new Set([
  "boundaries/dependencies",
  "no-restricted-globals",
  "no-restricted-imports",
  "no-restricted-properties",
  "no-restricted-syntax",
]);

let eslint: ESLint;

async function violations(filePath: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  const messages = result?.messages ?? [];
  expect(messages.filter((message) => message.fatal)).toEqual([]);
  return messages.flatMap(({ ruleId }) => ruleId ?? []);
}

beforeAll(async () => {
  eslint = new ESLint({
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    // The boundary rules need no type information, and loading it for every package is slow.
    ruleFilter: ({ ruleId }) => boundaryRules.has(ruleId),
    overrideConfig: { languageOptions: { parserOptions: { projectService: false } } },
  });
  await violations(core, ""); // Loading the configuration takes longer than a test may.
}, 60_000);

test.each([
  ["Prisma in core", core, 'import "prisma";'],
  ["Prisma in web", web, 'import "@prisma/orm-postgres/runtime";'],
  ["Prisma in the worker", worker, 'import "prisma/config";'],
  ["Prisma in core tests", coreTest, 'import "prisma";'],
  ["Next.js in core", core, 'import "next/server";'],
  ["an unlisted library in core", core, 'import "got";'],
  ["the file system in core", core, 'import "node:fs/promises";'],
  ["the network in core", core, 'import "http";'],
  ["a dynamic import in core", core, 'void import("node:fs");'],
  ["the database package in core", core, 'import "../../db/src/index.ts";'],
  ["an app in the database package", db, 'import "../../../apps/worker/src/worker.ts";'],
  ["Prisma in the pipeline", pipeline, 'import "prisma";'],
  ["an app in the pipeline", pipeline, 'import "../../../apps/worker/src/worker.ts";'],
  ["the pipeline in the database package", db, 'import "../../pipeline/src/index.ts";'],
  ["one app in another", web, 'import "../../worker/src/worker.ts";'],
])("refuses %s", async (_name, filePath, code) => {
  expect(await violations(filePath, code)).toEqual(["boundaries/dependencies"]);
});

test("refuses to load ONNX Runtime without switching off its reports", async () => {
  expect(await violations(worker, 'import "onnxruntime-node";')).toEqual(["no-restricted-imports"]);
});

test.each([
  ["Date.now()", "no-restricted-properties"],
  ["Temporal.Now.instant()", "no-restricted-properties"],
  ["new Date()", "no-restricted-syntax"],
  ["Date()", "no-restricted-syntax"],
  ["fetch('https://example.org')", "no-restricted-globals"],
  ["process.env", "no-restricted-globals"],
])("refuses %s in core", async (expression, rule) => {
  expect(await violations(core, `export const value = ${expression};`)).toEqual([rule]);
});

test.each([
  ["Prisma in the database package", db, 'import "prisma/config";'],
  ["core in the database package", db, 'import "../../core/src/index.ts";'],
  ["the database package in the worker", worker, 'import "../../../packages/db/src/index.ts";'],
  ["the pipeline in the worker", worker, 'import "../../../packages/pipeline/src/index.ts";'],
  ["the database package in the pipeline", pipeline, 'import "../../db/src/index.ts";'],
  ["core by its name in the worker", worker, 'import "@calmeleon/core";'],
  ["a listed library in core", core, 'import "ical.js"; import "zod/mini";'],
  ["Node.js in core tests", coreTest, 'import "node:fs";'],
  ["a given date in core", core, "export const at = (ms: number) => new Date(ms);"],
])("allows %s", async (_name, filePath, code) => {
  expect(await violations(filePath, code)).toEqual([]);
});
