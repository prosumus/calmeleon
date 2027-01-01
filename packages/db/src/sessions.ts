import type { Queries } from "./client.ts";

/** Logins that are still open. Better Auth creates and reads them. */
export function createSessionRepository(db: Queries) {
  const sessions = db.orm.public.Session;

  return {
    /** Logs a user out everywhere, except in the session with the ID `keptId`. */
    async deleteByUser(userId: string, keptId?: string): Promise<void> {
      const all = sessions.where({ userId });
      await (
        keptId === undefined ? all : all.where((each) => each.id.neq(keptId))
      ).deleteAndCount();
    },
  };
}

export type SessionRepository = ReturnType<typeof createSessionRepository>;
