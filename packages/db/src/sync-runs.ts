import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import type { Queries } from "./client.ts";

/** Log entry of one sync. */
export type SyncRun = Scalars<Models.public_SyncRun>;

export type SyncCounts = Pick<SyncRun, "received" | "added" | "changed" | "removed" | "skipped">;

export type SyncResult =
  | ({ outcome: "succeeded" | "held" } & SyncCounts)
  | { outcome: "unchanged" }
  /** `error` starts with a stable code. It must not contain the source's URL. */
  | { outcome: "failed"; error: string };

export function createSyncRunRepository(db: Queries) {
  const runs = db.orm.public.SyncRun;

  return {
    /**
     * Starts a run. Since only one runs at a time, an earlier one that never ended belongs to a
     * worker that died, and is marked as failed.
     */
    async start(sourceId: string, startedAt: Date): Promise<SyncRun> {
      await runs.where({ sourceId, outcome: "running" }).updateAndCount({
        outcome: "failed",
        finishedAt: startedAt,
        error: "interrupted: The worker ended during the run",
      });
      return runs.create({ sourceId, startedAt });
    },

    /** Ends a run. Returns `null` if it was deleted together with its source. */
    finish: (id: string, result: SyncResult, finishedAt: Date): Promise<SyncRun | null> =>
      runs.where({ id }).updateFirst({ ...result, finishedAt }),

    /** The latest run of each source that has one. */
    async listLatest(): Promise<SyncRun[]> {
      const latest = await db.query(
        db.raw.sql`
          SELECT run.id FROM "Source" source
          CROSS JOIN LATERAL (SELECT id FROM "SyncRun"
            WHERE "sourceId" = source.id ORDER BY "startedAt" DESC LIMIT 1) run`
          .returnsRow({ id: "pg/uuid@1" })
          .build(),
      );
      return await runs.where((run) => run.id.in(latest.map(({ id }) => id))).all();
    },

    /** The latest runs of a source, newest first. */
    listBySource: async (sourceId: string, limit = 50): Promise<SyncRun[]> =>
      await runs
        .where({ sourceId })
        .orderBy((run) => run.startedAt.desc())
        .limit(limit)
        .all(),
  };
}

export type SyncRunRepository = ReturnType<typeof createSyncRunRepository>;
