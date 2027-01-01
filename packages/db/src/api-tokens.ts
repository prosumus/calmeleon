import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import type { Queries } from "./client.ts";

type Row = Scalars<Models.public_ApiToken>;

/** An API token as it may be shown. Its hash stays in the database. */
export type ApiToken = Omit<Row, "tokenHash">;

export type ApiTokenInput = Pick<Row, "userId" | "name" | "tokenHash" | "expiresAt">;

// Writing at every request would be one write per read.
const LAST_USED_PRECISION_MS = 60_000;

function withoutHash(row: Row): ApiToken {
  const token: Partial<Row> = { ...row };
  delete token.tokenHash;
  return token as ApiToken;
}

export function createApiTokenRepository(db: Queries) {
  const tokens = db.orm.public.ApiToken;

  return {
    create: async (input: ApiTokenInput): Promise<ApiToken> =>
      withoutHash(await tokens.create(input)),

    async get(id: string): Promise<ApiToken | null> {
      const row = await tokens.first({ id });
      return row && withoutHash(row);
    },

    /** Newest first; of one user, or of all. */
    async list(userId?: string): Promise<ApiToken[]> {
      const rows = await tokens
        .where(userId === undefined ? {} : { userId })
        .orderBy((token) => token.createdAt.desc())
        .all();
      return rows.map(withoutHash);
    },

    /** Finds the token with this hash, unless it is revoked or expired, and notes its use. */
    async use(tokenHash: string, now: Date): Promise<ApiToken | null> {
      const row = await tokens.first({ tokenHash });
      if (!row || row.revokedAt || (row.expiresAt && row.expiresAt <= now)) return null;
      if (!row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() >= LAST_USED_PRECISION_MS) {
        await tokens.where({ id: row.id }).updateAndCount({ lastUsedAt: now });
      }
      return withoutHash(row);
    },

    /** Ends a token and returns whether it was still valid. */
    async revoke(id: string, revokedAt: Date): Promise<boolean> {
      return (await tokens.where({ id, revokedAt: null }).updateAndCount({ revokedAt })) > 0;
    },
  };
}

export type ApiTokenRepository = ReturnType<typeof createApiTokenRepository>;
