import type { AddressOrigin } from "@calmeleon/core";
import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import type { Queries } from "./client.ts";

/** Where events take place: a country, a city, a building or a part of one. */
export type Place = Scalars<Models.public_Place>;

/** Coordinates come in pairs. A country has no parent, everything else has one. */
type Contact = Pick<Place, "email" | "phone" | "website">;

export type PlaceInput = Omit<
  Place,
  "id" | "createdAt" | "updatedAt" | keyof AddressOrigin | keyof Contact
> &
  Partial<AddressOrigin & Contact>;

export function createPlaceRepository(db: Queries) {
  const places = db.orm.public.Place;

  return {
    create: (input: PlaceInput): Promise<Place> => places.create(input),

    get: (id: string): Promise<Place | null> => places.first({ id }),

    /** All places, by name. There are few enough that callers build the tree from this list. */
    list: async (): Promise<Place[]> => await places.orderBy((place) => place.name.asc()).all(),

    /** Lets others that change the tree wait until the transaction ends. */
    async lock(): Promise<void> {
      await db.execute(
        db.raw.sql`SELECT pg_advisory_xact_lock(hashtext('Place tree'))`.affectedCount().build(),
      );
    },

    /** Changes the given fields and returns the place, or `null` if it does not exist. */
    update: (id: string, changes: Partial<PlaceInput>): Promise<Place | null> =>
      places.where({ id }).updateFirst(changes),

    /** Deletes a place. Fails while something is below it. */
    async delete(id: string): Promise<boolean> {
      return (await places.where({ id }).deleteAndCount()) > 0;
    },

    /** IDs of the place and everything below it; empty if it does not exist. */
    async listSubtreeIds(id: string): Promise<string[]> {
      const rows = await db.query(
        db.raw.sql`
          WITH RECURSIVE subtree AS (
            SELECT id FROM "Place" WHERE id = ${id}::uuid
            UNION
            SELECT child.id FROM "Place" child JOIN subtree ON child."parentId" = subtree.id
          )
          SELECT id FROM subtree`
          .returnsRow({ id: "pg/uuid@1" })
          .build(),
      );
      return rows.map((row) => row.id);
    },
  };
}

export type PlaceRepository = ReturnType<typeof createPlaceRepository>;
