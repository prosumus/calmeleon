import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import { chunks } from "./chunks.ts";
import type { Queries } from "./client.ts";

/** Something the language model suggests for an event, and what a person decided about it. */
export type Suggestion = Scalars<Models.public_Suggestion>;

export type SuggestionKind = Suggestion["kind"];

export type SuggestionInput = Pick<Suggestion, "eventId" | "value" | "score" | "basedOn">;

/** What the suggestions need to know about an event that has a vector. */
export interface LabelledEvent extends Pick<
  Scalars<Models.public_Event>,
  "id" | "unitId" | "categories"
> {
  /** Whether it has a date that is not over, within the stored window. */
  isUpcoming: boolean;
}

/** Events that start at the same time. */
export interface SharedStart {
  /** A day for events that last all day. */
  start: string;
  eventIds: string[];
}

const keyOf = ({ eventId, value }: Pick<Suggestion, "eventId" | "value">) => `${eventId} ${value}`;

export function createSuggestionRepository(db: Queries) {
  const suggestions = db.orm.public.Suggestion;

  return {
    get: (id: string): Promise<Suggestion | null> => suggestions.first({ id }),

    /** All suggestions of a kind that wait for a person, the surest first. */
    listOpen: async (kind: SuggestionKind): Promise<Suggestion[]> =>
      await suggestions
        .where({ kind, status: "open" })
        .orderBy([(row) => row.score.desc(), (row) => row.id.asc()])
        .all(),

    listDecided: async (kind: SuggestionKind): Promise<Suggestion[]> =>
      await suggestions
        .where({ kind })
        .where((row) => row.status.neq("open"))
        .all(),

    /** How many suggestions of a kind have been accepted and rejected so far. */
    async countDecided(kind: SuggestionKind): Promise<{ accepted: number; rejected: number }> {
      const [row] = await db.query(
        db.raw.sql`
          SELECT count(*) FILTER (WHERE status = 'accepted')::int AS accepted,
            count(*) FILTER (WHERE status = 'rejected')::int AS rejected
          FROM "Suggestion" WHERE kind = ${kind}::text`
          .returnsRow({ accepted: "pg/int4@1", rejected: "pg/int4@1" })
          .build(),
      );
      return row ?? { accepted: 0, rejected: 0 };
    },

    /** The events that may have a vector, with what is known about them. */
    async listLabelled(now: Date): Promise<LabelledEvent[]> {
      const events = await db.orm.public.Event.where({
        withdrawnAt: null,
        visibility: "public",
        seriesId: null,
      })
        .select("id", "unitId", "categories")
        .all();
      const upcoming = await db.query(
        db.raw.sql`
          SELECT DISTINCT "eventId" AS id FROM "EventOccurrence"
          WHERE "endsAt" > ${now.toISOString()}::timestamptz`
          .returnsRow({ id: "pg/uuid@1" })
          .build(),
      );
      const ids = new Set(upcoming.map(({ id }) => id));
      return events.map((event) => ({ ...event, isUpcoming: ids.has(event.id) }));
    },

    /** The starts still to come that several events share. */
    async listSharedStarts(now: Date): Promise<SharedStart[]> {
      const rows = await db.query(
        db.raw.sql`
          SELECT coalesce("startsOn"::text, "startsAt"::text) AS start,
            string_agg("eventId"::text, ' ' ORDER BY "eventId") AS ids
          FROM "EventOccurrence" WHERE "endsAt" > ${now.toISOString()}::timestamptz
          GROUP BY 1 HAVING count(*) > 1 ORDER BY 1`
          .returnsRow({ start: "pg/text@1", ids: "pg/text@1" })
          .build(),
      );
      return rows.map(({ start, ids }) => ({ start, eventIds: ids.split(" ") }));
    },

    /**
     * Makes the open suggestions of a kind equal to the given ones. What a person has decided
     * stays as it is and is not suggested again. Returns whether anything changed.
     */
    async replaceOpen(
      kind: SuggestionKind,
      model: string,
      wanted: readonly SuggestionInput[],
    ): Promise<boolean> {
      const missing = new Map(wanted.map((row) => [keyOf(row), row]));
      const gone: string[] = [];
      let changed = false;
      for (const stored of await suggestions.where({ kind }).all()) {
        const row = missing.get(keyOf(stored));
        missing.delete(keyOf(stored));
        if (stored.status !== "open") continue;
        if (!row) {
          gone.push(stored.id);
          continue;
        }
        const { score, basedOn } = row;
        if (
          stored.score === score &&
          stored.model === model &&
          stored.basedOn.join() === basedOn.join()
        ) {
          continue;
        }
        changed = true;
        // Only if nobody has decided meanwhile.
        await suggestions
          .where({ id: stored.id, status: "open" })
          .updateAndCount({ score, basedOn, model });
      }
      for (const ids of chunks(gone)) {
        await suggestions
          .where((row) => row.id.in(ids))
          .where({ status: "open" })
          .deleteAndCount();
      }
      for (const rows of chunks([...missing.values()])) {
        // An event can be deleted while its suggestions are computed.
        const ids = rows.map(({ eventId }) => eventId);
        const existing = await db.orm.public.Event.where((event) => event.id.in(ids))
          .select("id")
          .all();
        const known = new Set(existing.map(({ id }) => id));
        const possible = rows.filter(({ eventId }) => known.has(eventId));
        if (possible.length === 0) continue;
        changed = true;
        await suggestions.createAndCount(
          possible.map(({ eventId, value, score, basedOn }) => ({
            eventId,
            value,
            score,
            basedOn,
            kind,
            model,
          })),
        );
      }
      return changed || gone.length > 0;
    },

    /** Returns `false` if somebody has decided already. */
    async decide(
      id: string,
      status: "accepted" | "rejected",
      decidedById: string,
      decidedAt: Date,
    ): Promise<boolean> {
      const count = await suggestions
        .where({ id, status: "open" })
        .updateAndCount({ status, decidedById, decidedAt });
      return count > 0;
    },
  };
}

export type SuggestionRepository = ReturnType<typeof createSuggestionRepository>;
