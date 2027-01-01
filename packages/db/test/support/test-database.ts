import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { Client } from "pg";

const packageRoot = fileURLToPath(new URL("../..", import.meta.url));

/** Runs the Prisma CLI in packages/db and returns its standard output. */
export async function prisma(...args: string[]): Promise<string> {
  const { stdout } = await promisify(execFile)("node_modules/.bin/prisma", args, {
    cwd: packageRoot,
    env: { ...process.env, PRISMA_DISABLE_TELEMETRY: "1" },
  });
  return stdout;
}

export interface TestDatabase {
  url: string;
  /** Adds a user without a login and returns the ID. Outside tests only the login adds users. */
  addUser(user?: { name?: string; role?: "user" | "admin" }): Promise<string>;
  /** Runs SQL and returns the rows, for data that only another part of the application writes. */
  execute(sql: string, values?: unknown[]): Promise<unknown[]>;
  stop(): Promise<void>;
}

async function execute(url: string, sql: string, values: unknown[] = []): Promise<unknown[]> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return (await client.query(sql, values)).rows as unknown[];
  } finally {
    await client.end();
  }
}

async function addUser(
  url: string,
  { name = "Somebody", role = "user" }: { name?: string; role?: "user" | "admin" } = {},
): Promise<string> {
  const id = randomUUID();
  await execute(
    url,
    `INSERT INTO "User" (id, name, email, role, "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, now(), now())`,
    [id, name, `${id}@example.org`, role],
  );
  return id;
}

/** Starts an empty PostgreSQL in Docker and applies all migrations. Stop it after the tests. */
export async function startTestDatabase(): Promise<TestDatabase> {
  const container = await new PostgreSqlContainer("postgres:18-alpine").start();
  const stop = async () => {
    await container.stop();
  };
  const url = container.getConnectionUri();
  try {
    await prisma("db", "migrate", "--db", url, "--no-advance-ref");
  } catch (error) {
    await stop();
    throw error;
  }
  return {
    url,
    addUser: (user) => addUser(url, user),
    execute: (sql, values) => execute(url, sql, values),
    stop,
  };
}
