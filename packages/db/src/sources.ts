import { DEFAULT_TIME_ZONE } from "@calmeleon/core";
import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import type { Queries } from "./client.ts";

/** One ICS link. `url` can contain a private token: never log or publish it unmasked. */
export type Source = Scalars<Models.public_Source>;

type Generated = "id" | "createdAt" | "updatedAt";
type Required = "slug" | "name" | "url" | "ownerUnitId";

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
      await sources.where({ id, url, timeZone }).updateAndCount(validators);
    },

    /** Deletes a source together with its source events and its run history. */
    async delete(id: string): Promise<boolean> {
      return (await sources.where({ id }).deleteAndCount()) > 0;
    },
  };
}

export type SourceRepository = ReturnType<typeof createSourceRepository>;
