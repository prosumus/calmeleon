import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import { chunks } from "./chunks.ts";
import type { Queries } from "./client.ts";

/**
 * An event as calmeleon publishes it. One with `withdrawnAt` currently has no source event and
 * must not be shown anywhere.
 */
export type PublishedEvent = Scalars<Models.public_Event>;

type Generated = "createdAt" | "updatedAt";

/** Everything except the times of the row itself. The caller chooses the ID. */
export type PublishedEventInput = Omit<PublishedEvent, Generated>;

export function createEventRepository(db: Queries) {
  const events = db.orm.public.Event;

  return {
    /**
     * Inside a transaction, lets others that build the published events wait until it ends, and
     * also every sync that wants to store events.
     */
    async lock(): Promise<void> {
      await db.execute(
        db.raw.sql`SELECT pg_advisory_xact_lock(hashtext('Published events'))`
          .affectedCount()
          .build(),
      );
      // In a fixed order, because a sync locks its source before it writes source events.
      await db.query(
        db.raw.sql`SELECT id FROM "Source" ORDER BY id FOR NO KEY UPDATE`
          .returnsRow({ id: "pg/uuid@1" })
          .build(),
      );
    },

    get: (id: string): Promise<PublishedEvent | null> => events.first({ id }),

    /** All events, including withdrawn ones and changed occurrences. */
    listAll: async (): Promise<PublishedEvent[]> => await events.all(),

    /** Stores new events. A series must come before its changed occurrences. */
    async createAll(inputs: readonly PublishedEventInput[]): Promise<void> {
      for (const rows of chunks(inputs)) await events.createAndCount(rows);
    },

    update: (
      id: string,
      changes: Partial<Omit<PublishedEventInput, "id">>,
    ): Promise<PublishedEvent | null> => events.where({ id }).updateFirst(changes),

    /** Takes events back. They keep their ID and their corrections for the case that they return. */
    async withdraw(ids: string[], withdrawnAt: Date): Promise<number> {
      let count = 0;
      for (const some of chunks(ids)) {
        count += await events
          .where((event) => event.id.in(some))
          .where({ withdrawnAt: null })
          .updateAndCount({ withdrawnAt });
      }
      return count;
    },

    /** Deletes withdrawn events that cannot return, because their source events were deleted. */
    async deleteForgotten(): Promise<number> {
      return events
        .where((event) => event.withdrawnAt.isNotNull())
        .where({ originId: null, seriesId: null })
        .deleteAndCount();
    },
  };
}

export type EventRepository = ReturnType<typeof createEventRepository>;
