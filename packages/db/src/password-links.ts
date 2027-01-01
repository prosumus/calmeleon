import type { Queries } from "./client.ts";

const identifierOf = (tokenHash: string) => `password-link:${tokenHash}`;

/** One-time links with which users set their password. Only the hash of a link is stored. */
export function createPasswordLinkRepository(db: Queries) {
  const verifications = db.orm.public.Verification;

  return {
    /** Stores a link. Earlier links of the user stop working. */
    async replace(userId: string, tokenHash: string, expiresAt: Date): Promise<void> {
      await verifications.where({ value: userId }).deleteAndCount();
      await verifications.create({
        identifier: identifierOf(tokenHash),
        value: userId,
        expiresAt,
      });
    },

    async delete(userId: string): Promise<void> {
      await verifications.where({ value: userId }).deleteAndCount();
    },

    /** Uses up a link and returns the ID of its user, or `null` if it is not valid (any more). */
    async use(tokenHash: string, now: Date): Promise<string | null> {
      const identifier = identifierOf(tokenHash);
      const link = await verifications.first({ identifier });
      if (!link || link.expiresAt <= now) return null;
      // Of two requests at the same time, only one deletes the row.
      const deleted = await verifications.where({ id: link.id }).deleteAndCount();
      return deleted > 0 ? link.value : null;
    },
  };
}

export type PasswordLinkRepository = ReturnType<typeof createPasswordLinkRepository>;
