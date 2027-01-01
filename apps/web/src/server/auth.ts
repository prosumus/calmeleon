import type { Database } from "@calmeleon/db";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { username } from "better-auth/plugins/username";

import type { AuthSettings } from "./auth-settings.ts";
import { LoginError } from "./errors.ts";
import { isUsername } from "./username.ts";

const SESSION_SECONDS = 12 * 60 * 60;
const LOCKED = "USER_IS_LOCKED";

/**
 * Sets up the login with user name and password. None of Better Auth's own addresses is open; the
 * functions in `login.ts` and `passwords.ts` call it. Users and passwords are written by
 * calmeleon's repositories, in one transaction with the audit log.
 */
export function createAuth(database: Database, settings: AuthSettings) {
  return betterAuth({
    baseURL: settings.appUrl,
    basePath: "/api/auth",
    secret: settings.secret,
    database: database.authAdapter,
    telemetry: { enabled: false },
    advanced: { database: { generateId: "uuid" } },
    session: { expiresIn: SESSION_SECONDS, disableSessionRefresh: true },

    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            const user = await database.users.get(session.userId);
            if (user?.lockedAt) throw new APIError("FORBIDDEN", { code: LOCKED });
            // Nothing uses these personal data.
            return { data: { ...session, ipAddress: null, userAgent: null } };
          },
        },
      },
    },

    plugins: [
      username({ displayUsername: false, usernameValidator: isUsername }),
      nextCookies(), // Must be the last one. Sets the cookies in server actions.
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

/** Opens a session, or returns `false` if the user name or the password is wrong. */
export async function signIn(
  auth: Auth,
  headers: Headers,
  credentials: { username: string; password: string },
): Promise<boolean> {
  try {
    await auth.api.signInUsername({ body: credentials, headers });
    return true;
  } catch (error) {
    if (!(error instanceof APIError) || error.statusCode >= 500) throw error;
    if (error.body?.code === LOCKED) throw new LoginError("locked");
    return false;
  }
}
