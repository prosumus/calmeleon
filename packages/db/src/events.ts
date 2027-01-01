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

/** Which events `search` finds besides the condition on units and text. */
export type EventSelection =
  | "all"
  /** Those with a date that is not over, within the stored window. */
  | "upcoming"
  /** Those with a correction of their own. */
  | "corrected"
  /** Those whose sources say something new in a corrected field. */
  | "source-changed"
  /** Those that belong to no unit, and are not hidden. */
  | "without-unit"
  /** Those without a managed place. */
  | "without-place";

/** A text that published events have as their place. */
export interface LocationText {
  text: string;
  /** The managed place of these events. */
  placeId: string | null;
  events: number;
}

export interface EventSearch {
  /** `null` finds events of all units and those without one. */
  unitIds: readonly string[] | null;
  /** Part of the title or the place, in any case. Empty finds everything. */
  text: string;
  selection: EventSelection;
  now: Date;
  limit: number;
  offset: number;
}

export interface FoundEvent {
  event: PublishedEvent;
  /** Its current or next date, if there is one within the stored window. */
  next: Scalars<Models.public_EventOccurrence> | null;
}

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

    async listByIds(ids: string[]): Promise<PublishedEvent[]> {
      const rows: PublishedEvent[] = [];
      for (const some of chunks(ids)) {
        rows.push(...(await events.where((event) => event.id.in(some)).all()));
      }
      return rows;
    },

    /**
     * The texts for places of upcoming events, the most frequent first. Leaves out events whose
     * place an editor has corrected.
     */
    async listLocations(now: Date): Promise<LocationText[]> {
      return db.query(
        db.raw.sql`
          SELECT event.location AS text, event."placeId", count(*)::int AS events
          FROM "Event" event
          WHERE event."withdrawnAt" IS NULL AND event.location IS NOT NULL
            AND EXISTS (SELECT 1 FROM "EventOccurrence" occurrence
              WHERE occurrence."eventId" = event.id
                AND occurrence."endsAt" >= (${now.toISOString()}::text)::timestamptz)
            AND NOT EXISTS (SELECT 1 FROM "EventCorrection" correction
              WHERE correction."eventId" = event.id AND correction.field = 'placeId')
          GROUP BY event.location, event."placeId"
          ORDER BY count(*) DESC, event.location`
          .returnsRow({
            text: "pg/text@1",
            placeId: { codecId: "pg/uuid@1", nullable: true },
            events: "pg/int4@1",
          })
          .build(),
      );
    },

    listTitles: async (ids: string[]): Promise<Pick<PublishedEvent, "id" | "title">[]> =>
      await events
        .where((event) => event.id.in(ids))
        .select("id", "title")
        .all(),

    /** The changed occurrences of a series, by date. */
    listChanges: async (seriesId: string): Promise<PublishedEvent[]> =>
      await events
        .where({ seriesId, withdrawnAt: null })
        .orderBy((event) => event.startsAt.asc())
        .all(),

    /**
     * Published events that are not withdrawn: first by their next date, then the past ones, the
     * latest first. `count` is the number of all that were found, or 0 behind the last page.
     */
    async search({
      unitIds,
      text,
      selection,
      now,
      limit,
      offset,
    }: EventSearch): Promise<{ items: FoundEvent[]; count: number }> {
      const search = { unitIds, text, selection, now: now.toISOString() };
      // `casefold` follows Unicode, whatever language the database was created with.
      const rows = await db.query(
        db.raw.sql`
          SELECT event.id, next.id AS "nextId", (count(*) OVER ())::int AS count
          FROM jsonb_to_record(${JSON.stringify(search)}::text::jsonb) AS search(
            "unitIds" uuid[], text text, selection text, now timestamptz)
          CROSS JOIN "Event" event
          LEFT JOIN LATERAL (
            SELECT occurrence.id, occurrence."startsAt" FROM "EventOccurrence" occurrence
            WHERE occurrence."eventId" = event.id
              AND (occurrence."endsAt" > search.now OR occurrence."startsAt" >= search.now)
            ORDER BY occurrence."startsAt" LIMIT 1
          ) next ON true
          WHERE event."withdrawnAt" IS NULL
            AND (search."unitIds" IS NULL OR event."unitId" = ANY (search."unitIds"))
            AND strpos(
              casefold(concat_ws(E'\\n', event.title, event.location) COLLATE "pg_unicode_fast"),
              casefold(normalize(search.text) COLLATE "pg_unicode_fast")) > 0
            AND CASE search.selection
              WHEN 'upcoming' THEN next.id IS NOT NULL
              WHEN 'corrected' THEN EXISTS (
                SELECT 1 FROM "EventCorrection" correction WHERE correction."eventId" = event.id)
              WHEN 'source-changed' THEN EXISTS (
                SELECT 1 FROM "EventCorrection" correction
                WHERE correction."eventId" = event.id
                  AND event."sourceValues" -> correction.field
                    <> coalesce(correction."sourceValue", 'null'::jsonb))
              WHEN 'without-unit' THEN event."unitId" IS NULL AND event.visibility = 'public'
              WHEN 'without-place' THEN event."placeId" IS NULL AND event.visibility = 'public'
              ELSE true
            END
          ORDER BY next."startsAt" NULLS LAST, event."startsAt" DESC, event.id
          LIMIT ${limit}::int OFFSET ${offset}::int`
          .returnsRow({
            id: "pg/uuid@1",
            nextId: { codecId: "pg/uuid@1", nullable: true },
            count: "pg/int4@1",
          })
          .build(),
      );
      const ids = rows.map(({ id }) => id);
      const nextIds = rows.flatMap(({ nextId }) => nextId ?? []);
      const [found, dates] = [
        await events.where((event) => event.id.in(ids)).all(),
        await db.orm.public.EventOccurrence.where((date) => date.id.in(nextIds)).all(),
      ];
      const byId = new Map(found.map((event) => [event.id, event]));
      const nextOf = new Map(dates.map((date) => [date.eventId, date]));
      return {
        count: rows[0]?.count ?? 0,
        items: ids.flatMap((id) => {
          const event = byId.get(id);
          return event ? [{ event, next: nextOf.get(id) ?? null }] : [];
        }),
      };
    },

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
