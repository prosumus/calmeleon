import type { EventTime, Occurrence, Recurrence, Repeating } from "@calmeleon/core";
import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import { chunks } from "./chunks.ts";
import type { Queries } from "./client.ts";

type EventRow = Scalars<Models.public_Event>;
type Row = Scalars<Models.public_EventOccurrence>;

/** What is needed to calculate the occurrences of a published event. */
export interface RepeatingEvent extends Repeating {
  id: string;
  timeZone: string;
  /** A withdrawn event takes place at no time. */
  withdrawn: boolean;
  /** Original dates of this series that are published as events of their own. */
  replaced: string[];
}

export function createEventOccurrenceRepository(db: Queries) {
  const events = db.orm.public.Event;
  const occurrences = db.orm.public.EventOccurrence;

  return {
    /** IDs of published events in a fixed order, to go through all of them in steps. */
    async listEventIds(limit: number, after: string | null): Promise<string[]> {
      const rows = await (after === null ? events : events.where((event) => event.id.gt(after)))
        .select("id")
        .orderBy((event) => event.id.asc())
        .limit(limit)
        .all();
      return rows.map(({ id }) => id);
    },

    /**
     * Reads events for the calculation. Inside a transaction, nobody else can change them or
     * their occurrences until it ends.
     */
    async readEvents(ids: string[]): Promise<RepeatingEvent[]> {
      await db.execute(
        db.raw.sql`
          SELECT id FROM "Event" WHERE id::text = ANY(string_to_array(${ids.join()}, ','))
          ORDER BY id FOR UPDATE`
          .affectedCount()
          .build(),
      );
      const [rows, exceptions] = [
        await events.where((event) => event.id.in(ids)).all(),
        await events
          .where((event) => event.seriesId.in(ids))
          .where({ withdrawnAt: null })
          .select("seriesId", "recurrenceId")
          .all(),
      ];
      const replaced = Map.groupBy(exceptions, ({ seriesId }) => seriesId);
      return rows.map((row) => ({
        id: row.id,
        timeZone: row.timeZone,
        withdrawn: row.withdrawnAt !== null,
        time: toTime(row),
        // Written from a `Recurrence`, so the shape is known.
        recurrence: row.recurrence as unknown as Recurrence | null,
        replaced: (replaced.get(row.id) ?? []).flatMap(({ recurrenceId }) => recurrenceId ?? []),
      }));
    },

    async listByEvent(eventId: string): Promise<Row[]> {
      return await occurrences
        .where({ eventId })
        .orderBy((occurrence) => occurrence.startsAt.asc())
        .all();
    },

    /** Makes these the only occurrences of the events in the map. Writes only what differs. */
    async replace(wanted: ReadonlyMap<string, readonly Occurrence[]>): Promise<void> {
      const stored = await occurrences
        .where((occurrence) => occurrence.eventId.in([...wanted.keys()]))
        .all();
      const missing = new Map(
        [...wanted].flatMap(([eventId, list]) =>
          list.map((occurrence) => {
            const row = {
              eventId,
              ...occurrence,
              startsAt: new Date(occurrence.startsAt),
              endsAt: new Date(occurrence.endsAt),
            };
            return [keyOf(row), row] as const;
          }),
        ),
      );
      const outdated = stored.filter((row) => !missing.delete(keyOf(row))).map(({ id }) => id);

      for (const ids of chunks(outdated)) {
        await occurrences.where((occurrence) => occurrence.id.in(ids)).deleteAndCount();
      }
      for (const rows of chunks([...missing.values()])) await occurrences.createAndCount(rows);
    },
  };
}

export type EventOccurrenceRepository = ReturnType<typeof createEventOccurrenceRepository>;

const keyOf = ({ eventId, startsAt, endsAt, startsOn, endsOn }: Omit<Row, "id">) =>
  [eventId, startsAt.toISOString(), endsAt.toISOString(), startsOn, endsOn].join();

/** When an event takes place, out of its columns. */
export function toTime({ startsAt, endsAt, startsOn, endsOn, timeZone }: EventRow): EventTime {
  return startsOn && endsOn
    ? { allDay: true, startsOn, endsOn }
    : {
        allDay: false,
        startsAt: toInstant(startsAt),
        endsAt: toInstant(endsAt),
        timeZone,
      };
}

export const toInstant = (date: Date) =>
  Temporal.Instant.fromEpochMilliseconds(date.getTime()).toString({ smallestUnit: "second" });
