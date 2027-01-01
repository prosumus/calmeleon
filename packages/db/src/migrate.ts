import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { createPostgresControlClient, type ControlClient } from "@prisma/orm-postgres/control";

interface MigrationLog {
  info(details: object, message: string): void;
}

export interface SchemaOptions {
  url: string;
  /** Directory with `prisma/contract.json` and `migrations/`, like this package. */
  directory: string;
  log: MigrationLog;
  /** How long to wait for the database, or for its schema. */
  timeoutMs?: number;
  retryMs?: number;
}

interface Contract {
  storage: { storageHash: string };
}

const TIMEOUT_MS = 5 * 60_000;
const RETRY_MS = 2_000;

/**
 * Waits until the database answers, then applies the migrations it does not have yet. Runs at the
 * same time wait for each other, and a failed run changes nothing.
 *
 * Does nothing if the database is already ahead, which happens when an older version is installed
 * again: every schema has to work with the version before it.
 */
export async function migrateDatabase(options: SchemaOptions): Promise<void> {
  const { directory, log } = options;
  const contract = await readContract(directory);
  const client = await retry("database not ready", options, () => connect(options.url));
  try {
    if (await hasReached(client, contract)) {
      log.info({}, "schema is current");
      return;
    }
    const result = await client.migrate({
      contract,
      migrationsDir: join(directory, "migrations"),
      invocation: { cwd: directory, configPath: undefined, dbGiven: true },
    });
    if (!result.ok) throw new Error("migration failed", { cause: result.failure });
    log.info({ schema: contract.storage.storageHash }, "schema migrated");
  } finally {
    await client.close();
  }
}

/** Waits until the migrations have been applied, by `migrateDatabase` in another process. */
export async function waitForSchema(options: SchemaOptions): Promise<void> {
  const contract = await readContract(options.directory);
  await retry("schema not ready", options, async () => {
    const client = await connect(options.url);
    try {
      if (!(await hasReached(client, contract))) throw new Error("migrations are missing");
    } finally {
      await client.close();
    }
  });
  options.log.info({}, "schema is ready");
}

async function readContract(directory: string): Promise<Contract> {
  return JSON.parse(await readFile(join(directory, "prisma/contract.json"), "utf8")) as Contract;
}

async function connect(url: string): Promise<ControlClient> {
  const client = createPostgresControlClient({ connection: url });
  try {
    await client.connect();
    return client;
  } catch (error) {
    await client.close();
    throw error;
  }
}

/** Whether the schema is or once was the one in the contract. Later ones must work as well. */
async function hasReached(client: ControlClient, { storage }: Contract): Promise<boolean> {
  return (await client.readLedger("app")).some(({ to }) => to === storage.storageHash);
}

async function retry<T>(
  message: string,
  { log, timeoutMs = TIMEOUT_MS, retryMs = RETRY_MS }: SchemaOptions,
  attempt: () => Promise<T>,
): Promise<T> {
  const deadline = performance.now() + timeoutMs;
  for (;;) {
    try {
      return await attempt();
    } catch (error) {
      if (performance.now() + retryMs > deadline) throw error;
      log.info({ reason: describe(error) }, message);
      await sleep(retryMs);
    }
  }
}

/** The message with those of its causes. They name host and user, never the password. */
function describe(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  return error.cause === undefined ? error.message : `${error.message}: ${describe(error.cause)}`;
}
