import type { SourceEvent } from "@calmeleon/core";
import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import type { Queries } from "./client.ts";

type Row = Scalars<Models.public_SourceEvent>;

/** An event as its source delivered it, and what calmeleon knows about it. */
export interface StoredSourceEvent extends Pick<
  Row,
  "id" | "sourceId" | "contentHash" | "removedAt" | "eventId" | "createdAt" | "updatedAt"
> {
  event: SourceEvent;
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
  return {
    ...stored,
    event: {
      // Written by toRow, so the shape is known.
      ...(data as unknown as Omit<SourceEvent, "uid" | "recurrenceId" | "raw">),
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

    /** All events of a source, including removed ones. */
    async listBySource(sourceId: string): Promise<StoredSourceEvent[]> {
      const rows = await events
        .where({ sourceId })
        .orderBy([(event) => event.uid.asc(), (event) => event.recurrenceId.asc()])
        .all();
      return rows.map(fromRow);
    },

    /** How many events the source contains at the moment. */
    async countPresent(sourceId: string): Promise<number> {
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
    async listPresent(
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
    async assign(ids: string[], eventId: string | null): Promise<number> {
      return events.where((event) => event.id.in(ids)).updateAndCount({ eventId });
    },
  };
}

export type SourceEventRepository = ReturnType<typeof createSourceEventRepository>;
