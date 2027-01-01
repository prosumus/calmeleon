import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import type { Queries } from "./client.ts";

export type AuditEntry = Scalars<Models.public_AuditLog>;

export interface AuditInput {
  /** `null` if calmeleon itself made the change. */
  actorId: string | null;
  /** What happened, such as `right.granted`. */
  action: string;
  targetType: string;
  targetId: string;
  /** JSON without secrets. */
  details?: Record<string, string | null>;
}

export function createAuditLogRepository(db: Queries) {
  const entries = db.orm.public.AuditLog;

  return {
    /** Call it in the transaction of the change it describes. */
    async record(input: AuditInput): Promise<void> {
      await entries.create(input);
    },

    /** The latest changes to anything, newest first. */
    listLatest: async (limit: number): Promise<AuditEntry[]> =>
      await entries
        .orderBy((entry) => entry.createdAt.desc())
        .limit(limit)
        .all(),

    /** What happened to one object, oldest first. */
    listByTarget: async (targetType: string, targetId: string): Promise<AuditEntry[]> =>
      await entries
        .where({ targetType, targetId })
        .orderBy((entry) => entry.createdAt.asc())
        .all(),
  };
}

export type AuditLogRepository = ReturnType<typeof createAuditLogRepository>;
