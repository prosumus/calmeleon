import { type Database, openDatabase } from "@calmeleon/db";
import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";

import { type IdentityProvider, startIdentityProvider } from "./identity-provider.ts";

/** This login name becomes an admin. */
export const ADMIN = "admin";

export interface LoginEnvironment {
  databaseServer: TestDatabase;
  database: Database;
  identityProvider: IdentityProvider;
  /** Variables for a web process that uses them. */
  env: Record<string, string>;
  stop(): Promise<void>;
}

/** Starts an empty database and an identity provider for a website at `appUrl`. */
export async function startLoginEnvironment(appUrl: string): Promise<LoginEnvironment> {
  const identityProvider = await startIdentityProvider({ appUrl });
  const databaseServer = await startTestDatabase();
  const database = openDatabase({ url: databaseServer.url });
  return {
    databaseServer,
    database,
    identityProvider,
    env: {
      DATABASE_URL: databaseServer.url,
      APP_URL: appUrl,
      AUTH_SECRET: "only-for-tests-only-for-tests-only-for-tests",
      OIDC_ISSUER: identityProvider.issuer,
      OIDC_CLIENT_ID: identityProvider.clientId,
      OIDC_CLIENT_SECRET: identityProvider.clientSecret,
      ADMIN_EMAILS: `${ADMIN}@example.org`,
    },
    async stop() {
      await database.close();
      await Promise.all([databaseServer.stop(), identityProvider.stop()]);
    },
  };
}
