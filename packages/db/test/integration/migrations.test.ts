import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, expect, test } from "vitest";

import { prisma, startTestDatabase, type TestDatabase } from "../support/test-database.ts";

const read = (path: string) => readFile(new URL(`../../${path}`, import.meta.url), "utf8");

let database: TestDatabase;

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(() => database?.stop());

test("the migrations turn an empty database into the one in the contract", async () => {
  // Fails on any difference, also on something the contract does not mention.
  await prisma("db", "verify", "--strict", "--db", database.url);
});

test("migrating again changes nothing", async () => {
  const output = await prisma("db", "migrate", "--db", database.url, "--no-advance-ref", "--json");

  expect(JSON.parse(output)).toMatchObject({ ok: true, result: { migrations: [] } });
});

test("the committed contract files belong to contract.prisma", async () => {
  const directory = await mkdtemp(join(tmpdir(), "calmeleon-contract-"));
  try {
    await prisma("contract", "emit", "--output-path", directory);
    for (const file of ["contract.json", "contract.d.ts"]) {
      expect(await readFile(join(directory, file), "utf8")).toBe(await read(`prisma/${file}`));
    }
  } finally {
    await rm(directory, { recursive: true });
  }
});

test("the next migration starts at the current contract", async () => {
  const contract = JSON.parse(await read("prisma/contract.json")) as {
    storage: { storageHash: string };
  };
  const ref = JSON.parse(await read("migrations/app/refs/db.json")) as { hash: string };

  expect(ref.hash).toBe(contract.storage.storageHash);
});
