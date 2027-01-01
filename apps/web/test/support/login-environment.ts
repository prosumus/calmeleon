import { type Database, openDatabase, type UserRole } from "@calmeleon/db";
import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";
import { hashPassword } from "better-auth/crypto";

/** The user name of the first admin. */
export const ADMIN = "admin";
/** The password of everybody in the tests. */
export const PASSWORD = "only for tests";
export const SETUP_CODE = "setup-code-only-for-tests";

export interface LoginEnvironment {
  databaseServer: TestDatabase;
  database: Database;
  /** Variables for a web process that uses them. */
  env: Record<string, string>;
  /** Adds a user who can log in with `PASSWORD`, and returns the ID. */
  addUser(username: string, user?: { name?: string; role?: UserRole }): Promise<string>;
  stop(): Promise<void>;
}

/**
 * Starts an empty database for a website at `appUrl`. It contains the user "admin", unless the
 * test wants to set up the installation itself.
 */
export async function startLoginEnvironment(
  appUrl: string,
  { isSetUp = true }: { isSetUp?: boolean } = {},
): Promise<LoginEnvironment> {
  const databaseServer = await startTestDatabase();
  const database = openDatabase({ url: databaseServer.url });
  const hash = await hashPassword(PASSWORD);
  const environment: LoginEnvironment = {
    databaseServer,
    database,
    env: {
      DATABASE_URL: databaseServer.url,
      APP_URL: appUrl,
      AUTH_SECRET: "only-for-tests-only-for-tests-only-for-tests",
      SETUP_CODE,
    },
    async addUser(username, { name = username, role = "user" } = {}) {
      const { id } = await database.users.create({ username, name, role });
      await database.passwords.set(id, hash);
      return id;
    },
    async stop() {
      await database.close();
      await databaseServer.stop();
    },
  };
  if (isSetUp) await environment.addUser(ADMIN, { role: "admin" });
  return environment;
}
