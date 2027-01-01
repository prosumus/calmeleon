import type { Database } from "@calmeleon/db";

import { type Auth, createAuth } from "./auth.ts";
import { type AuthSettings, readAuthSettings } from "./auth-settings.ts";
import { requireDatabase } from "./database.ts";

export interface Runtime {
  settings: AuthSettings;
  database: Database;
  auth: Auth;
}

// As in database.ts, one for the whole process.
const shared = globalThis as typeof globalThis & { calmeleonRuntime?: Runtime | null };

/** The database and the login of this process, or `null` if no login is set up. */
export function getRuntime(): Runtime | null {
  if (shared.calmeleonRuntime === undefined) {
    const settings = readAuthSettings(process.env);
    if (settings) {
      const database = requireDatabase();
      shared.calmeleonRuntime = { settings, database, auth: createAuth(database, settings) };
    } else {
      shared.calmeleonRuntime = null;
    }
  }
  return shared.calmeleonRuntime;
}
