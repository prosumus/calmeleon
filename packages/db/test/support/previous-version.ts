import { cp, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = fileURLToPath(new URL("../..", import.meta.url));

/**
 * Copies the contract and the migrations as they were before the last migration, and returns the
 * new directory. Tests use it to play an upgrade. Delete it at the end.
 */
export async function createPreviousVersion(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "calmeleon-previous-"));
  const migrations = join(directory, "migrations");
  await cp(join(packageRoot, "migrations"), migrations, { recursive: true });

  const names = (await readdir(join(migrations, "app"))).filter((name) => name !== "refs");
  const last = join(migrations, "app", names.sort().at(-1)!);
  const { from } = await readJson(join(last, "migration.json"));
  await rm(last, { recursive: true });

  const ref = join(migrations, "app/refs/db.json");
  await writeFile(ref, JSON.stringify({ ...(await readJson(ref)), hash: from }));
  await cp(
    join(migrations, `snapshots/${from}/contract.json`),
    join(directory, "prisma/contract.json"),
  );
  return directory;
}

async function readJson(path: string): Promise<Record<string, string>> {
  return JSON.parse(await readFile(path, "utf8")) as Record<string, string>;
}
