import { rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { Client } from "pg";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

import { migrateDatabase, waitForSchema } from "../../src/index.ts";
import { createPreviousVersion } from "../support/previous-version.ts";

const packageRoot = fileURLToPath(new URL("../..", import.meta.url));

let container: StartedPostgreSqlContainer;
let previous: string;

beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:18-alpine").start();
  previous = await createPreviousVersion();
});
afterAll(async () => {
  await container?.stop();
  if (previous) await rm(previous, { recursive: true });
});

async function createDatabase(name: string): Promise<string> {
  const client = new Client({ connectionString: container.getConnectionUri() });
  await client.connect();
  await client.query(`CREATE DATABASE ${name}`);
  await client.end();
  const url = new URL(container.getConnectionUri());
  url.pathname = name;
  return url.href;
}

const options = (url: string, directory = packageRoot) => ({
  url,
  directory,
  log: { info: vi.fn() },
  timeoutMs: 1_000,
  retryMs: 100,
});
const messages = ({ log }: ReturnType<typeof options>) => [
  ...new Set(log.info.mock.calls.map(([, message]) => message as string)),
];

test("migrates an empty database, and does nothing the second time", async () => {
  const url = await createDatabase("fresh");
  const first = options(url);
  const second = options(url);

  await migrateDatabase(first);
  await migrateDatabase(second);

  expect(messages(first)).toEqual(["schema migrated"]);
  expect(messages(second)).toEqual(["schema is current"]);
});

test("two runs at the same time do not disturb each other", async () => {
  const url = await createDatabase("parallel");

  await Promise.all([migrateDatabase(options(url)), migrateDatabase(options(url))]);

  await waitForSchema(options(url));
});

test("a new version waits for its migration, the previous version keeps working after it", async () => {
  const url = await createDatabase("upgrade");
  await expect(waitForSchema(options(url, previous))).rejects.toThrow("migrations are missing");
  await migrateDatabase(options(url, previous));
  await waitForSchema(options(url, previous));

  await expect(waitForSchema(options(url))).rejects.toThrow("migrations are missing");
  const waiting = options(url);
  const ready = waitForSchema({ ...waiting, timeoutMs: 20_000 });
  await vi.waitFor(() => expect(messages(waiting)).toEqual(["schema not ready"]));
  await migrateDatabase(options(url));
  await ready;
  expect(messages(waiting)).toEqual(["schema not ready", "schema is ready"]);

  // Also when the previous version is installed again.
  const rollback = options(url, previous);
  await migrateDatabase(rollback);
  await waitForSchema(options(url, previous));
  expect(messages(rollback)).toEqual(["schema is current"]);
});

test("waits for a database that does not answer, and never logs the password", async () => {
  const unreachable = options("postgresql://somebody:hunter2@127.0.0.1:1/calmeleon");

  await expect(migrateDatabase(unreachable)).rejects.toThrow();

  expect(messages(unreachable)).toEqual(["database not ready"]);
  expect(JSON.stringify(unreachable.log.info.mock.calls)).not.toContain("hunter2");
});
