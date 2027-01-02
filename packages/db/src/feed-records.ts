import type { FeedOrganizerData, FeedPlaceData } from "@calmeleon/core";
import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import type { Queries } from "./client.ts";

/** A place that feeds name by a UID. `placeId` is the managed place that an admin linked. */
export type FeedPlace = Scalars<Models.public_FeedPlace>;

/** An organiser that feeds name by a UID. `unitId` is the unit that an admin linked. */
export type FeedOrganizer = Scalars<Models.public_FeedOrganizer>;

export function createFeedPlaceRepository(db: Queries) {
  const records = db.orm.public.FeedPlace;

  return {
    get: (id: string): Promise<FeedPlace | null> => records.first({ id }),

    list: async (): Promise<FeedPlace[]> =>
      await records.orderBy([(record) => record.name.asc(), (record) => record.uid.asc()]).all(),

    /** Stores what feeds say. The link of a known record stays. */
    async save({ uid, ...data }: FeedPlaceData): Promise<FeedPlace> {
      return records.upsert({ create: { uid, ...data }, update: data, conflictOn: ["uid"] });
    },

    /** Returns `null` if there is no such record. */
    link: (id: string, placeId: string | null): Promise<FeedPlace | null> =>
      records.where({ id }).updateFirst({ placeId }),
  };
}

export type FeedPlaceRepository = ReturnType<typeof createFeedPlaceRepository>;

export function createFeedOrganizerRepository(db: Queries) {
  const records = db.orm.public.FeedOrganizer;

  return {
    get: (id: string): Promise<FeedOrganizer | null> => records.first({ id }),

    list: async (): Promise<FeedOrganizer[]> =>
      await records.orderBy([(record) => record.name.asc(), (record) => record.uid.asc()]).all(),

    /** Stores what feeds say. The link of a known record stays. */
    async save({ uid, ...data }: FeedOrganizerData): Promise<FeedOrganizer> {
      return records.upsert({ create: { uid, ...data }, update: data, conflictOn: ["uid"] });
    },

    /** Returns `null` if there is no such record. */
    link: (id: string, unitId: string | null): Promise<FeedOrganizer | null> =>
      records.where({ id }).updateFirst({ unitId }),
  };
}

export type FeedOrganizerRepository = ReturnType<typeof createFeedOrganizerRepository>;
