import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import { chunks } from "./chunks.ts";
import type { Queries } from "./client.ts";

type Row = Scalars<Models.public_EventEmbedding>;

/** The vector of a published event, and of which text it is. */
export interface EventVector extends Pick<Row, "eventId" | "textHash"> {
  vector: Float32Array;
}

/** What is stored for an event, without the vector itself. */
export type StoredVector = Pick<Row, "eventId" | "model" | "textHash">;

/** What the language model may read of an event. */
export type EmbeddableEvent = Pick<
  Scalars<Models.public_Event>,
  "id" | "title" | "location" | "description"
>;

/** Rows with a vector are long, so fewer go into one statement. */
const ROWS = 500;

export function createEventEmbeddingRepository(db: Queries) {
  const embeddings = db.orm.public.EventEmbedding;

  return {
    /**
     * The events the language model may read: published and open to everybody. A changed occurrence
     * is left out, because it belongs to its series.
     */
    listEvents: async (): Promise<EmbeddableEvent[]> =>
      await db.orm.public.Event.where({ withdrawnAt: null, visibility: "public", seriesId: null })
        .select("id", "title", "location", "description")
        .all(),

    listStored: async (): Promise<StoredVector[]> =>
      await embeddings.select("eventId", "model", "textHash").all(),

    /** The vectors of one model. */
    async list(model: string): Promise<EventVector[]> {
      const rows = await embeddings.where({ model }).select("eventId", "textHash", "vector").all();
      return rows.map((row) => ({ ...row, vector: Float32Array.from(row.vector) }));
    },

    /** Stores vectors, replacing earlier ones of the same events and model. */
    async save(model: string, vectors: readonly EventVector[]): Promise<void> {
      for (const some of chunks(vectors, ROWS)) {
        const ids = some.map(({ eventId }) => eventId);
        // An event can be deleted while its vector is computed.
        const existing = await db.orm.public.Event.where((event) => event.id.in(ids))
          .select("id")
          .all();
        const known = new Set(existing.map(({ id }) => id));
        await embeddings
          .where((row) => row.eventId.in(ids))
          .where({ model })
          .deleteAndCount();
        const rows = some.filter(({ eventId }) => known.has(eventId));
        if (rows.length === 0) continue;
        await embeddings.createAndCount(
          rows.map(({ vector, ...row }) => ({ ...row, model, vector: [...vector] })),
        );
      }
    },

    /** Deletes the vectors of all other models, and those of these events. */
    async remove(model: string, eventIds: readonly string[]): Promise<void> {
      await embeddings.where((row) => row.model.neq(model)).deleteAndCount();
      for (const ids of chunks(eventIds)) {
        await embeddings.where((row) => row.eventId.in(ids)).deleteAndCount();
      }
    },
  };
}

export type EventEmbeddingRepository = ReturnType<typeof createEventEmbeddingRepository>;
