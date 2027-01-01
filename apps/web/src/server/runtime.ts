import type { Database } from "@calmeleon/db";

import { type Auth, createAuth } from "./auth.ts";
import { type AuthSettings, readAuthSettings } from "./auth-settings.ts";
import { requireDatabase } from "./database.ts";
import { createLoginLimits, type LoginLimits } from "./login-limits.ts";

export interface Runtime {
  settings: AuthSettings;
  database: Database;
  auth: Auth;
  limits: LoginLimits;
}

/** Puts together what the login needs. */
export function createRuntime(database: Database, settings: AuthSettings): Runtime {
  return { settings, database, auth: createAuth(database, settings), limits: createLoginLimits() };
}

// As in database.ts, one for the whole process.
const shared = globalThis as typeof globalThis & { calmeleonRuntime?: Runtime | null };

/** The database and the login of this process, or `null` if no login is set up. */
export function getRuntime(): Runtime | null {
  if (shared.calmeleonRuntime === undefined) {
    const settings = readAuthSettings(process.env);
    shared.calmeleonRuntime = settings && createRuntime(requireDatabase(), settings);
  }
  return shared.calmeleonRuntime;
}
