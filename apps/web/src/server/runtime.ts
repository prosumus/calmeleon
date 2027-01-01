import { type Database, openDatabase, readDatabaseUrl } from "@calmeleon/db";

import { type Auth, createAuth } from "./auth.ts";
import { type AuthSettings, readAuthSettings } from "./auth-settings.ts";

export interface Runtime {
  settings: AuthSettings;
  database: Database;
  auth: Auth;
}

// Next.js loads modules more than once, above all in development. The process needs one pool.
const shared = globalThis as typeof globalThis & { calmeleonRuntime?: Runtime | null };

/** The database and the login of this process, or `null` if no login is set up. */
export function getRuntime(): Runtime | null {
  if (shared.calmeleonRuntime === undefined) {
    const settings = readAuthSettings(process.env);
    if (settings) {
      const database = openDatabase({ url: readDatabaseUrl(process.env) });
      shared.calmeleonRuntime = { settings, database, auth: createAuth(database, settings) };
    } else {
      shared.calmeleonRuntime = null;
    }
  }
  return shared.calmeleonRuntime;
}
