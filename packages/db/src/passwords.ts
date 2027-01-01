import type { Queries } from "./client.ts";

/** How Better Auth marks a password among the ways to log in. */
const PROVIDER_ID = "credential";

/** The hashes of the passwords. A user without one cannot log in. */
export function createPasswordRepository(db: Queries) {
  const accounts = db.orm.public.Account;

  return {
    async getHash(userId: string): Promise<string | null> {
      const account = await accounts.first({ providerId: PROVIDER_ID, accountId: userId });
      return account?.password ?? null;
    },

    /** Sets or replaces the password. */
    async set(userId: string, hash: string): Promise<void> {
      await accounts.upsert({
        conflictOn: ["providerId", "accountId"],
        create: { providerId: PROVIDER_ID, accountId: userId, userId, password: hash },
        update: { password: hash },
      });
    },

    async delete(userId: string): Promise<void> {
      await accounts.where({ providerId: PROVIDER_ID, accountId: userId }).deleteAndCount();
    },

    /** The IDs of all users who have a password. */
    async listUserIds(): Promise<string[]> {
      const rows = await accounts.where({ providerId: PROVIDER_ID }).select("userId").all();
      return rows.map(({ userId }) => userId);
    },
  };
}

export type PasswordRepository = ReturnType<typeof createPasswordRepository>;
