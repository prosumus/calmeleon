import { type Database, openDatabase, readDatabaseUrl } from "@calmeleon/db";

// Next.js loads modules more than once, above all in development. The process needs one pool.
const shared = globalThis as typeof globalThis & { calmeleonDatabase?: Database };

/** The database of this process. Throws if `DATABASE_URL` is missing. */
export function requireDatabase(): Database {
  return (shared.calmeleonDatabase ??= openDatabase({ url: readDatabaseUrl(process.env) }));
}

/** The database of this process, or `null` if none is set up. Then there is nothing to show. */
export const getDatabase = (): Database | null =>
  process.env["DATABASE_URL"] ? requireDatabase() : null;
