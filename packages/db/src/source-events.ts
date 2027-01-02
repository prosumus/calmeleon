import { NO_FURTHER_FIELDS, type SourceEvent } from "@calmeleon/core";
import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import { chunks } from "./chunks.ts";
import type { Queries } from "./client.ts";

type Row = Scalars<Models.public_SourceEvent>;

/** An event as its source delivered it, and what calmeleon knows about it. */
export interface StoredSourceEvent extends Pick<
  Row,
  "id" | "sourceId" | "contentHash" | "removedAt" | "eventId" | "createdAt" | "updatedAt"
> {
  event: SourceEvent;
}

/** Which published event a source event is part of. */
export interface EventLink {
  /** ID of the source event. */
  id: string;
  eventId: string | null;
}

export interface DeliveredEvent {
  sourceId: string;
  event: SourceEvent;
  /** Changes whenever the event does. */
  contentHash: string;
}

// The column is never NULL, because NULLs would not count as equal in its unique key.
const NO_RECURRENCE_ID = "";

export function toRow({ sourceId, event, contentHash }: DeliveredEvent) {
  const { uid, recurrenceId, raw, ...data } = event;
  return {
    key: { sourceId, uid, recurrenceId: recurrenceId ?? NO_RECURRENCE_ID },
    // An interface is not assignable to a JSON type, although this one holds only JSON.
    content: { raw, data: data as unknown as Row["data"], contentHash },
  };
}

export function fromRow({ uid, recurrenceId, raw, data, ...stored }: Row): StoredSourceEvent {
  // Written by toRow, so the shape is known. Rows from before a field existed do not have it.
  const known = data as unknown as Omit<SourceEvent, "uid" | "recurrenceId" | "raw">;
  const { organizerDetails, coOrganizers } = { ...NO_FURTHER_FIELDS, ...known };
  const noDetails = NO_FURTHER_FIELDS.organizerDetails;
  return {
    ...stored,
    event: {
      ...NO_FURTHER_FIELDS,
      ...known,
      organizerDetails: { ...noDetails, ...organizerDetails },
      coOrganizers: coOrganizers.map((each) => ({ ...noDetails, ...each })),
      uid,
      recurrenceId: recurrenceId === NO_RECURRENCE_ID ? null : recurrenceId,
      raw,
    },
  };
}

export function createSourceEventRepository(db: Queries) {
  const events = db.orm.public.SourceEvent;

  return {
    async get(id: string): Promise<StoredSourceEvent | null> {
      const row = await events.first({ id });
      return row && fromRow(row);
    },

    async listByIds(ids: string[]): Promise<StoredSourceEvent[]> {
      const rows: Row[] = [];
      for (const some of chunks(ids)) {
        rows.push(...(await events.where((event) => event.id.in(some)).all()));
      }
      return rows.map(fromRow);
    },

    /** The unit of the published event that each source event is part of, `null` for none. */
    async listUnitIds(ids: string[]): Promise<Map<string, string | null>> {
      const rows = await db.query(
        db.raw.sql`
          SELECT stored.id, event."unitId" FROM "SourceEvent" stored
          LEFT JOIN "Event" event ON event.id = stored."eventId"
          WHERE stored.id::text = ANY(string_to_array(${ids.join()}, ','))`
          .returnsRow({ id: "pg/uuid@1", unitId: { codecId: "pg/uuid@1", nullable: true } })
          .build(),
      );
      return new Map(rows.map(({ id, unitId }) => [id, unitId]));
    },

    /** All events of a source, including removed ones. */
    async listBySource(sourceId: string): Promise<StoredSourceEvent[]> {
      const rows = await events
        .where({ sourceId })
        .orderBy([(event) => event.uid.asc(), (event) => event.recurrenceId.asc()])
        .all();
      return rows.map(fromRow);
    },

    /** How many events the source contains at the moment. */
    async countPresentBySource(sourceId: string): Promise<number> {
      const [row] = await db.query(
        db.raw.sql`
          SELECT count(*)::int AS count FROM "SourceEvent"
          WHERE "sourceId" = ${sourceId}::uuid AND "removedAt" IS NULL`
          .returnsRow({ count: "pg/int4@1" })
          .build(),
      );
      return row?.count ?? 0;
    },

    /**
     * Some of the events that the source contains at the moment: series and what starts at `from`
     * or later come first, by start, then the past ones.
     */
    async listPresentBySource(
      sourceId: string,
      { from, limit }: { from: Date; limit: number },
    ): Promise<StoredSourceEvent[]> {
      // Instants and dates are texts that sort correctly, also among each other.
      const order = await db.query(
        db.raw.sql`
          SELECT id FROM (
            SELECT id, COALESCE(data->'time'->>'startsAt', data->'time'->>'startsOn') AS start,
              jsonb_typeof(data->'recurrence') = 'object' AS repeats
            FROM "SourceEvent" WHERE "sourceId" = ${sourceId}::uuid AND "removedAt" IS NULL
          ) event
          ORDER BY (repeats OR start >= ${from.toISOString().slice(0, 10)}::text) DESC, start, id
          LIMIT ${limit}::int`
          .returnsRow({ id: "pg/uuid@1" })
          .build(),
      );
      const ids = order.map(({ id }) => id);
      const rows = await events.where((event) => event.id.in(ids)).all();
      const byId = new Map(rows.map((row) => [row.id, row]));
      return ids.flatMap((id) => byId.get(id) ?? []).map(fromRow);
    },

    /** The events of all sources, without removed ones. */
    async listPresent(): Promise<StoredSourceEvent[]> {
      return (await events.where({ removedAt: null }).all()).map(fromRow);
    },

    /** IDs of the sources that a published event comes from. */
    async listSourceIds(eventId: string): Promise<string[]> {
      const rows = await events.where({ eventId }).select("sourceId").all();
      return [...new Set(rows.map(({ sourceId }) => sourceId))];
    },

    /** Source events, removed or not, that are linked to a published event, and that event. */
    async listLinks(): Promise<EventLink[]> {
      const rows = await events
        .where((event) => event.eventId.isNotNull())
        .select("id", "eventId")
        .all();
      return rows;
    },

    /** The sources of every published event, in no order. */
    async listEventSources(): Promise<{ eventId: string; sourceId: string }[]> {
      return db.query(
        db.raw.sql`
          SELECT DISTINCT "eventId", "sourceId" FROM "SourceEvent" WHERE "eventId" IS NOT NULL`
          .returnsRow({ eventId: "pg/uuid@1", sourceId: "pg/uuid@1" })
          .build(),
      );
    },

    /**
     * Stores an event under its source, UID and RECURRENCE-ID, replacing an earlier delivery.
     * An event that had been removed counts as present again. Its published event stays.
     */
    async upsert(delivered: DeliveredEvent): Promise<StoredSourceEvent> {
      const { key, content } = toRow(delivered);
      const row = await events.upsert({
        create: { ...key, ...content },
        update: { ...content, removedAt: null },
        conflictOn: ["sourceId", "uid", "recurrenceId"],
      });
      return fromRow(row);
    },

    /** Marks events as missing from their source and returns how many were not marked before. */
    async markRemoved(ids: string[], removedAt: Date): Promise<number> {
      return events
        .where((event) => event.id.in(ids))
        .where({ removedAt: null })
        .updateAndCount({ removedAt });
    },

    /** Links source events to the published event built from them; `null` removes the link. */
    async assign(links: readonly EventLink[]): Promise<void> {
      if (links.length === 0) return;
      await db.execute(
        db.raw.sql`
          UPDATE "SourceEvent" stored SET "eventId" = link."eventId"
          FROM jsonb_to_recordset(${JSON.stringify(links)}::text::jsonb)
            AS link(id uuid, "eventId" uuid)
          WHERE stored.id = link.id`
          .affectedCount()
          .build(),
      );
    },
  };
}

export type SourceEventRepository = ReturnType<typeof createSourceEventRepository>;
