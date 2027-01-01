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

    /** Changes the given fields and returns the source, or `null` if it does not exist. */
    update: (id: string, changes: Partial<SourceInput>): Promise<Source | null> =>
      sources.where({ id }).updateFirst(changes),

    /** Deletes a source together with its source events and its run history. */
    async delete(id: string): Promise<boolean> {
      return (await sources.where({ id }).deleteAndCount()) > 0;
    },
  };
}

export type SourceRepository = ReturnType<typeof createSourceRepository>;
