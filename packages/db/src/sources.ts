import { DEFAULT_TIME_ZONE, FEED_READER_VERSION } from "@calmeleon/core";
import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import type { Queries } from "./client.ts";

/** One ICS link. `url` can contain a private token: never log or publish it unmasked. */
export type Source = Scalars<Models.public_Source>;

type Generated = "id" | "createdAt" | "updatedAt";
type Required = "slug" | "name" | "url" | "ownerUnitId";

/** What decides when a source is synchronised next. */
export interface SourceSchedule {
  id: string;
  slug: string;
  intervalMinutes: number;
  /** `null` if there was no run yet. */
  lastStartedAt: Date | null;
  /** How many runs have failed since the last good one. */
  failures: number;
  /** When the last run started that did not fail. */
  lastSuccessAt: Date | null;
  /** Whether the last run waits for the decision of an editor. */
  held: boolean;
}

export type SourceInput = Pick<Source, Required> & Partial<Omit<Source, Generated | Required>>;

export function createSourceRepository(db: Queries) {
  const sources = db.orm.public.Source;

  return {
    create: (input: SourceInput): Promise<Source> =>
      sources.create({ timeZone: DEFAULT_TIME_ZONE, ...input }),

    get: (id: string): Promise<Source | null> => sources.first({ id }),

    /** Finds a source by the name that rules use. */
    getBySlug: (slug: string): Promise<Source | null> => sources.first({ slug }),

    list: async (): Promise<Source[]> => await sources.orderBy((source) => source.name.asc()).all(),

    /**
     * Changes the given fields and returns the source, or `null` if it does not exist.
     * A new link or time zone makes the next sync read the file again, even if it is unchanged.
     */
    update: (id: string, changes: Partial<SourceInput>): Promise<Source | null> => {
      const readAgain = changes.url !== undefined || changes.timeZone !== undefined;
      return sources
        .where({ id })
        .updateFirst({ ...(readAgain && { etag: null, lastModified: null }), ...changes });
    },

    /** The schedules of all sources that are not paused. */
    async listSchedules(): Promise<SourceSchedule[]> {
      return db.query(
        db.raw.sql`
          SELECT source.id, source.slug, source."intervalMinutes",
            last."startedAt" AS "lastStartedAt", good."startedAt" AS "lastSuccessAt",
            COALESCE(last.outcome = 'held', false) AS held,
            (SELECT count(*)::int FROM "SyncRun" run
              WHERE run."sourceId" = source.id AND run.outcome = 'failed'
                AND run."startedAt" > COALESCE(good."startedAt", '-infinity')) AS failures
          FROM "Source" source
          LEFT JOIN LATERAL (SELECT "startedAt", outcome FROM "SyncRun"
            WHERE "sourceId" = source.id ORDER BY "startedAt" DESC LIMIT 1) last ON true
          LEFT JOIN LATERAL (SELECT "startedAt" FROM "SyncRun"
            WHERE "sourceId" = source.id AND outcome NOT IN ('failed', 'running')
            ORDER BY "startedAt" DESC LIMIT 1) good ON true
          WHERE source.enabled`
          .returnsRow({
            id: "pg/uuid@1",
            slug: "pg/text@1",
            intervalMinutes: "pg/int4@1",
            lastStartedAt: { codecId: "pg/timestamptz-date@1", nullable: true },
            lastSuccessAt: { codecId: "pg/timestamptz-date@1", nullable: true },
            held: "pg/bool@1",
            failures: "pg/int4@1",
          })
          .build(),
      );
    },

    /**
     * Inside a transaction, lets others that lock the same source wait until it ends.
     * Returns `false` if the source does not exist.
     */
    async lock(id: string): Promise<boolean> {
      const rows = await db.query(
        db.raw.sql`SELECT id FROM "Source" WHERE id = ${id}::uuid FOR UPDATE`
          .returnsRow({ id: "pg/uuid@1" })
          .build(),
      );
      return rows.length > 0;
    },

    /**
     * Remembers what the server said about the version that was just stored. Does nothing if the
     * link or the time zone has changed since `source` was read.
     */
    async saveValidators(
      { id, url, timeZone }: Source,
      validators: Pick<Source, "etag" | "lastModified">,
    ): Promise<void> {
      await sources
        .where({ id, url, timeZone })
        .updateAndCount({ ...validators, readerVersion: FEED_READER_VERSION });
    },

    /** Deletes a source together with its source events and its run history. */
    async delete(id: string): Promise<boolean> {
      return (await sources.where({ id }).deleteAndCount()) > 0;
    },
  };
}

export type SourceRepository = ReturnType<typeof createSourceRepository>;
