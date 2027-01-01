import { type Database, type JobQueue, openJobQueue, readDatabaseUrl } from "@calmeleon/db";

import { type Auth, createAuth } from "./auth.ts";
import { type AuthSettings, readAuthSettings } from "./auth-settings.ts";
import { requireDatabase } from "./database.ts";
import { createLoginLimits, type LoginLimits } from "./login-limits.ts";

export interface Runtime {
  settings: AuthSettings;
  database: Database;
  queue: JobQueue;
  auth: Auth;
  limits: LoginLimits;
}

/** Puts together what requests need. */
export function createRuntime(
  database: Database,
  queue: JobQueue,
  settings: AuthSettings,
): Runtime {
  const auth = createAuth(database, settings);
  return { settings, database, queue, auth, limits: createLoginLimits() };
}

// As in database.ts, one for the whole process.
const shared = globalThis as typeof globalThis & { calmeleonRuntime?: Runtime | null };

/** The database and the login of this process, or `null` if no login is set up. */
export function getRuntime(): Runtime | null {
  if (shared.calmeleonRuntime === undefined) {
    const settings = readAuthSettings(process.env);
    if (settings) {
      const queue = openJobQueue({
        url: readDatabaseUrl(process.env),
        onError: (error) => console.error("The job queue failed", error),
      });
      shared.calmeleonRuntime = createRuntime(requireDatabase(), queue, settings);
    } else {
      shared.calmeleonRuntime = null;
    }
  }
  return shared.calmeleonRuntime;
}
