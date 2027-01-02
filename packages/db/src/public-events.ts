import {
  createPlaceDirectory,
  filterClauses,
  toPosition,
  type EventDate,
  type EventFilter,
  type EventTime,
  type Occurrence,
  type PlaceDirectory,
  type Position,
  type PublicPlace,
  type Recurrence,
} from "@calmeleon/core";
import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import { chunks } from "./chunks.ts";
import type { Queries } from "./client.ts";
import { toInstant, toTime } from "./event-occurrences.ts";
import { createOrgUnitRepository } from "./org-units.ts";
import { createPlaceRepository } from "./places.ts";

/** The same spelling for texts that the database finds equal. */
const fold = (text: string) => text.normalize().toLowerCase().replaceAll("ß", "ss");

type Row = Scalars<Models.public_Event>;

/** What everybody may see of an event. */
export interface PublicEvent extends Pick<
  Row,
  | "id"
  | "description"
  | "location"
  | "organizerName"
  | "categories"
  | "status"
  | "timeZone"
  | "unitId"
  | "seriesId"
  | "recurrenceId"
  | "updatedAt"
> {
  title: string | null;
  /** The managed place. `location` is what the source calls it. */
  place: PublicPlace | null;
  /** Both in one line, for people. */
  where: string | null;
  /** The same with the address. */
  fullWhere: string | null;
  /** Exact coordinates from a source. Those of the place count more. */
  position: Position | null;
  /** Only `http` and `https`. */
  url: string | null;
  time: EventTime;
  recurrence: Recurrence | null;
}

export interface PublicOccurrence {
  event: PublicEvent;
  occurrence: Occurrence;
}

/** A place in the list of occurrences, which is ordered by both. */
export interface OccurrencePosition {
  startsAt: string;
  eventId: string;
}

export interface OccurrenceQuery {
  /** All of them have to match. */
  filters: readonly EventFilter[];
  /** Leaves out what has ended by then. */
  from?: Date | undefined;
  /** Leaves out what starts then or later. */
  to?: Date | undefined;
  after?: OccurrencePosition | undefined;
  limit: number;
}

export interface PublicEventDetails {
  event: PublicEvent;
  /** Names of the sources the event came from. */
  sources: string[];
  /** All dates within the stored window, in order. */
  occurrences: Occurrence[];
}

/** A single event, or a series with its changed occurrences, as far as a filter selects them. */
export interface PublicSeries {
  /** `null` if only changed occurrences were selected. */
  event: PublicEvent | null;
  changes: PublicEvent[];
  /** Original dates of changed occurrences that were not selected. The series takes none there. */
  hidden: EventDate[];
}

/** The published events that everybody may see. Everything the public gets comes from here. */
export function createPublicEventRepository(db: Queries) {
  const events = db.orm.public.Event;
  const ids = { id: "pg/uuid@1", seriesId: { codecId: "pg/uuid@1", nullable: true } } as const;

  /** IDs of public events that are not withdrawn and whose sources all have the permission. */
  const open = () =>
    db.raw.sql`
      SELECT event.id, event."seriesId" FROM "Event" event
      WHERE event."withdrawnAt" IS NULL AND event.visibility = 'public'
        AND EXISTS (SELECT 1 FROM "SourceEvent" stored WHERE stored."eventId" = event.id)
        AND NOT EXISTS (
          SELECT 1 FROM "SourceEvent" stored JOIN "Source" source ON source.id = stored."sourceId"
          WHERE stored."eventId" = event.id AND source."publishPermission" IS NULL
        )`.returnsRow(ids);

  /** IDs of the events that everybody may see. A changed occurrence also needs an open series. */
  const visible = () =>
    db.raw.sql`
      SELECT event.id, event."seriesId" FROM (${open()}) event
      WHERE event."seriesId" IS NULL
        OR EXISTS (SELECT 1 FROM (${open()}) series WHERE series.id = event."seriesId")`.returnsRow(
      ids,
    );

  /** IDs of the visible events that match all filters. The only place that decides this. */
  async function matching(filters: readonly EventFilter[]) {
    const units = createOrgUnitRepository(db);
    const places = createPlaceRepository(db);
    const withAllBelow = async (tree: typeof units | typeof places, values: Iterable<string>) => {
      const ids = new Set<string>();
      for (const value of values) {
        for (const id of await tree.listSubtreeIds(value)) ids.add(id);
      }
      return [...ids];
    };
    /** The places that have one of the texts in a name or the address, with all inside of them. */
    const placesWith = async (texts: readonly string[]) => {
      const wanted = texts.map(fold);
      const found = (await places.list()).filter(({ name, aliases, address }) =>
        [name, ...aliases, address ?? ""].some((text) =>
          wanted.some((each) => fold(text).includes(each)),
        ),
      );
      return withAllBelow(
        places,
        found.map(({ id }) => id),
      );
    };
    const clauses = [];
    for (const clause of filterClauses(filters)) {
      const { field, values } = clause;
      if (field === "unit") {
        clauses.push({ ...clause, values: await withAllBelow(units, values) });
      } else if (field === "place") {
        clauses.push({ ...clause, values: await withAllBelow(places, values) });
      } else if (field === "location") {
        clauses.push({ ...clause, places: await placesWith(values) });
      } else {
        clauses.push(clause);
      }
    }
    // `casefold` follows Unicode, whatever language the database was created with: ß equals SS.
    // Only the wanted texts are normalised; doing it for all events takes most of the time.
    return db.raw.sql`
      SELECT event.id, event."seriesId" FROM "Event" event
      JOIN (${visible()}) visible ON visible.id = event.id
      WHERE NOT EXISTS (
        SELECT 1 FROM (
          SELECT field, exclude, "values" AS exact, places,
            ARRAY(SELECT casefold(normalize(value) COLLATE "pg_unicode_fast") FROM unnest("values") value)
              AS folded
          FROM jsonb_to_recordset(${JSON.stringify(clauses)}::text::jsonb)
            AS clause(field text, exclude boolean, "values" text[], places text[])
          OFFSET 0
        ) clause
        WHERE clause.exclude = CASE clause.field
          WHEN 'unit' THEN coalesce(event."unitId"::text = ANY (clause.exact), false)
          WHEN 'place' THEN coalesce(event."placeId"::text = ANY (clause.exact), false)
          WHEN 'source' THEN EXISTS (
            SELECT 1 FROM "SourceEvent" stored
            WHERE stored."eventId" = event.id AND stored."sourceId"::text = ANY (clause.exact))
          WHEN 'category' THEN EXISTS (
            SELECT 1 FROM unnest(event.categories) category
            WHERE casefold(category COLLATE "pg_unicode_fast") = ANY (clause.folded))
          WHEN 'location' THEN EXISTS (
            SELECT 1 FROM unnest(clause.folded) wanted
            WHERE strpos(casefold(event.location COLLATE "pg_unicode_fast"), wanted) > 0)
            OR coalesce(event."placeId"::text = ANY (clause.places), false)
          WHEN 'q' THEN EXISTS (
            SELECT 1 FROM unnest(clause.folded) wanted
            WHERE strpos(casefold(event.title COLLATE "pg_unicode_fast"), wanted) > 0
              OR strpos(casefold(event.description COLLATE "pg_unicode_fast"), wanted) > 0)
        END
      )`.returnsRow(ids);
  }

  async function read(ids: readonly string[]): Promise<Map<string, PublicEvent>> {
    const found = new Map<string, PublicEvent>();
    let directory: PlaceDirectory | undefined;
    for (const some of chunks(ids)) {
      const rows = await events
        .where((event) => event.id.in(some))
        // They can have changed since their IDs were read.
        .where({ visibility: "public", withdrawnAt: null })
        .all();
      if (rows.some(({ placeId }) => placeId !== null)) {
        directory ??= createPlaceDirectory(await createPlaceRepository(db).list());
      }
      for (const row of rows) found.set(row.id, toPublicEvent(row, directory));
    }
    return found;
  }

  return {
    /** What takes place, one entry per date, by start. Only dates within the stored window. */
    async listOccurrences({
      filters,
      from,
      to,
      after,
      limit,
    }: OccurrenceQuery): Promise<{ items: PublicOccurrence[]; next: OccurrencePosition | null }> {
      const page = {
        from: from?.toISOString(),
        to: to?.toISOString(),
        afterStart: after?.startsAt,
        afterId: after?.eventId,
      };
      const rows = await db.query(
        db.raw.sql`
          SELECT occurrence."eventId", occurrence."startsAt", occurrence."endsAt",
            occurrence."startsOn"::text AS "startsOn", occurrence."endsOn"::text AS "endsOn"
          FROM "EventOccurrence" occurrence
          JOIN (${await matching(filters)}) matching ON matching.id = occurrence."eventId"
          CROSS JOIN jsonb_to_record(${JSON.stringify(page)}::text::jsonb) AS page(
            "from" timestamptz, "to" timestamptz, "afterStart" timestamptz, "afterId" uuid)
          WHERE (page."from" IS NULL
              OR occurrence."endsAt" > page."from" OR occurrence."startsAt" >= page."from")
            AND (page."to" IS NULL OR occurrence."startsAt" < page."to")
            AND (page."afterId" IS NULL OR
              (occurrence."startsAt", occurrence."eventId") > (page."afterStart", page."afterId"))
          ORDER BY occurrence."startsAt", occurrence."eventId"
          LIMIT (${String(limit + 1)}::text)::int`
          .returnsRow({
            eventId: "pg/uuid@1",
            startsAt: "pg/timestamptz-date@1",
            endsAt: "pg/timestamptz-date@1",
            startsOn: { codecId: "pg/text@1", nullable: true },
            endsOn: { codecId: "pg/text@1", nullable: true },
          })
          .build(),
      );
      const shown = rows.slice(0, limit);
      const found = await read([...new Set(shown.map(({ eventId }) => eventId))]);
      const last = rows.length > limit ? shown.at(-1) : undefined;
      return {
        items: shown.flatMap(({ eventId, ...dates }) => {
          const event = found.get(eventId);
          return event ? [{ event, occurrence: toOccurrence(dates) }] : [];
        }),
        next: last ? { startsAt: toInstant(last.startsAt), eventId: last.eventId } : null,
      };
    },

    /** `null` if the event does not exist or may not be seen. */
    async get(id: string): Promise<PublicEventDetails | null> {
      const [found] = await db.query(
        db.raw.sql`SELECT visible.id FROM (${visible()}) visible WHERE visible.id = ${id}::uuid`
          .returnsRow({ id: "pg/uuid@1" })
          .build(),
      );
      const event = found && (await read([id])).get(id);
      if (!event) return null;
      const sources = await db.query(
        db.raw.sql`
          SELECT DISTINCT source.name FROM "SourceEvent" stored
          JOIN "Source" source ON source.id = stored."sourceId"
          WHERE stored."eventId" = ${id}::uuid ORDER BY source.name`
          .returnsRow({ name: "pg/text@1" })
          .build(),
      );
      const dates = await db.orm.public.EventOccurrence.where({ eventId: id })
        .orderBy((occurrence) => occurrence.startsAt.asc())
        .all();
      return {
        event,
        sources: sources.map(({ name }) => name),
        occurrences: dates.map(toOccurrence),
      };
    },

    /**
     * The events behind `listOccurrences` with the same filters, in a fixed order. A series also
     * brings its changed occurrences from before the stored window.
     */
    async listSeries(filters: readonly EventFilter[]): Promise<PublicSeries[]> {
      const matches = await db.query(
        db.raw.sql`
          SELECT matching.id, matching."seriesId", EXISTS (
            SELECT 1 FROM "EventOccurrence" occurrence WHERE occurrence."eventId" = matching.id
          ) AS current
          FROM (${await matching(filters)}) matching ORDER BY matching.id`
          .returnsRow({
            id: "pg/uuid@1",
            seriesId: { codecId: "pg/uuid@1", nullable: true },
            current: "pg/bool@1",
          })
          .build(),
      );
      const mainIds = new Set(
        matches.flatMap(({ id, seriesId, current }) => (!seriesId && current ? [id] : [])),
      );
      const selected = matches.filter(
        ({ id, seriesId, current }) =>
          mainIds.has(id) || (seriesId && current) || (seriesId && mainIds.has(seriesId)),
      );
      const found = await read(selected.map(({ id }) => id));

      const series = new Map<string, PublicSeries>();
      for (const id of mainIds) {
        const event = found.get(id);
        if (event) series.set(id, { event, changes: [], hidden: [] });
      }
      for (const { id, seriesId } of selected) {
        const change = seriesId && found.get(id);
        if (!change) continue;
        const entry = series.get(seriesId) ?? { event: null, changes: [], hidden: [] };
        entry.changes.push(change);
        series.set(seriesId, entry);
      }
      const repeating = [...series].flatMap(([id, { event }]) => (event?.recurrence ? [id] : []));
      for (const ids of chunks(repeating)) {
        const changes = await events
          .where((event) => event.seriesId.in(ids))
          .where({ withdrawnAt: null })
          .select("id", "seriesId", "recurrenceId")
          .orderBy((event) => event.recurrenceId.asc())
          .all();
        for (const { id, seriesId, recurrenceId } of changes) {
          if (seriesId && recurrenceId && !found.has(id)) {
            series.get(seriesId)?.hidden.push(recurrenceId);
          }
        }
      }
      return [...series.values()];
    },

    /** IDs of the places of all events that have not ended by `from`. */
    async listPlaceIds(from: Date): Promise<string[]> {
      const rows = await db.query(
        db.raw.sql`
          SELECT DISTINCT event."placeId" AS id FROM "Event" event
          JOIN (${visible()}) visible ON visible.id = event.id
          WHERE event."placeId" IS NOT NULL
            AND EXISTS (SELECT 1 FROM "EventOccurrence" occurrence
              WHERE occurrence."eventId" = event.id
                AND occurrence."endsAt" >= (${from.toISOString()}::text)::timestamptz)`
          .returnsRow({ id: "pg/uuid@1" })
          .build(),
      );
      return rows.map(({ id }) => id);
    },

    /** The categories of all events that have not ended by `from`, each in one spelling. */
    async listCategories(from: Date): Promise<string[]> {
      const rows = await db.query(
        db.raw.sql`
          SELECT min(category) AS name FROM "Event" event
          JOIN (${visible()}) visible ON visible.id = event.id
          CROSS JOIN unnest(event.categories) category
          WHERE EXISTS (SELECT 1 FROM "EventOccurrence" occurrence
            WHERE occurrence."eventId" = event.id
              AND occurrence."endsAt" >= (${from.toISOString()}::text)::timestamptz)
          GROUP BY casefold(category COLLATE "pg_unicode_fast")
          ORDER BY min(category) COLLATE "und-x-icu"`
          .returnsRow({ name: "pg/text@1" })
          .build(),
      );
      return rows.map(({ name }) => name);
    },
  };
}

export type PublicEventRepository = ReturnType<typeof createPublicEventRepository>;

/** Names every column, so that a new one does not become public by accident. */
function toPublicEvent(row: Row, places: PlaceDirectory | undefined): PublicEvent {
  const where = (withAddress: boolean) =>
    places ? places.describe(row.location, row.placeId, withAddress) : row.location;
  return {
    id: row.id,
    title: row.title || null,
    description: row.description,
    location: row.location,
    place: places?.get(row.placeId) ?? null,
    where: where(false),
    fullWhere: where(true),
    position: toPosition(row),
    url: toWebAddress(row.url),
    organizerName: row.organizerName,
    categories: row.categories,
    status: row.status,
    time: toTime(row),
    timeZone: row.timeZone,
    // Written from a `Recurrence`, so the shape is known.
    recurrence: row.recurrence as unknown as Recurrence | null,
    unitId: row.unitId,
    seriesId: row.seriesId,
    recurrenceId: row.recurrenceId,
    updatedAt: row.updatedAt,
  };
}

/** Feeds can contain anything here, such as `javascript:`. */
function toWebAddress(url: string | null): string | null {
  const parsed = url === null ? null : URL.parse(url);
  return parsed && /^https?:$/.test(parsed.protocol) ? parsed.href : null;
}

const toOccurrence = ({
  startsAt,
  endsAt,
  startsOn,
  endsOn,
}: Omit<Occurrence, "startsAt" | "endsAt"> & { startsAt: Date; endsAt: Date }): Occurrence => ({
  startsAt: toInstant(startsAt),
  endsAt: toInstant(endsAt),
  startsOn,
  endsOn,
});
