import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { PostgreSqlContainer } from "@testcontainers/postgresql";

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
  stop(): Promise<void>;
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
  return { url, stop };
}
