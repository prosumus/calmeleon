import type { Database } from "@calmeleon/db";
import { betterAuth } from "better-auth";
import { genericOAuth } from "better-auth/plugins/generic-oauth";

import type { AuthSettings } from "./auth-settings.ts";

/** Name of the identity provider in the callback address, `/api/auth/callback/oidc`. */
export const PROVIDER_ID = "oidc";

const SESSION_SECONDS = 12 * 60 * 60;

/** Sets up the login through the identity provider. */
export function createAuth(database: Database, settings: AuthSettings) {
  return betterAuth({
    baseURL: settings.appUrl,
    basePath: "/api/auth",
    secret: settings.secret,
    database: database.authAdapter,
    telemetry: { enabled: false },
    advanced: { database: { generateId: "uuid" } },
    onAPIError: { errorURL: `${settings.appUrl}/login` },

    // After half a day the identity provider is asked again, so that people who left are out.
    session: { expiresIn: SESSION_SECONDS, disableSessionRefresh: true },

    account: {
      updateAccountOnSignIn: false,
      // An address can pass to another person, who must not get the rights of the previous one.
      accountLinking: { enabled: false },
    },

    databaseHooks: {
      account: {
        create: {
          // Nothing calls the provider on behalf of a user, so its tokens are not kept.
          before: (account) =>
            Promise.resolve({
              data: { ...account, accessToken: null, refreshToken: null, idToken: null },
            }),
        },
      },
      session: {
        create: {
          before: async (session) => {
            await promoteConfiguredAdmin(database, settings, session.userId);
            // Nothing uses these personal data.
            return { data: { ...session, ipAddress: null, userAgent: null } };
          },
        },
      },
    },

    plugins: [
      genericOAuth({
        config: [
          {
            providerId: PROVIDER_ID,
            discoveryUrl: `${settings.issuer}/.well-known/openid-configuration`,
            requireIdTokenVerification: true,
            clientId: settings.clientId,
            clientSecret: settings.clientSecret,
            scopes: settings.scopes,
            overrideUserInfo: true,
            disableProviderLogout: true,
            mapProfileToUser: (profile) => ({
              name: displayName(profile),
              ...(settings.trustEmail ? { emailVerified: true } : {}),
            }),
          },
        ],
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

/** The name to show for a user; not every provider sends `name`. */
export function displayName(profile: Readonly<Record<string, unknown>>): string {
  const names = [profile["name"], profile["preferred_username"], profile["email"]];
  return names.find((name): name is string => typeof name === "string" && name !== "") ?? "";
}

/** Makes the user an admin if the settings say so. An unverified address proves nothing. */
async function promoteConfiguredAdmin(
  database: Database,
  settings: AuthSettings,
  userId: string,
): Promise<void> {
  const user = await database.users.get(userId);
  if (!user?.emailVerified || !settings.adminEmails.includes(user.email)) return;
  await database.transaction(async ({ users, auditLog }) => {
    if (!(await users.setRole(userId, "admin"))) return;
    await auditLog.record({
      actorId: null,
      action: "user.role-changed",
      targetType: "User",
      targetId: userId,
      details: { role: "admin" },
    });
  });
}
