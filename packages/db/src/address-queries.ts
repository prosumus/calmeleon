import type { LookedUpAddress } from "@calmeleon/core";
import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import type { Queries } from "./client.ts";

type Row = Scalars<Models.public_AddressQuery>;

/** What the pipeline wants to know about addresses in feeds, and what the worker found out. */
export function createAddressQueryRepository(db: Queries) {
  const queries = db.orm.public.AddressQuery;

  return {
    /** Adds what nobody has asked before. */
    async request(wanted: readonly string[]): Promise<void> {
      await db.execute(
        db.raw.sql`
          INSERT INTO "AddressQuery" (id, query, "createdAt", "updatedAt")
          SELECT gen_random_uuid(), query, now(), now()
          FROM jsonb_array_elements_text(${JSON.stringify(wanted)}::text::jsonb) query
          ON CONFLICT (query) DO NOTHING`
          .affectedCount()
          .build(),
      );
    },

    /** The answers by query. `null` stands for one without a certain result. */
    async listAnswers(): Promise<Map<string, LookedUpAddress | null>> {
      const rows = await queries.where((each) => each.answeredAt.isNotNull()).all();
      // Written by `answer`, so the shape is known.
      return new Map(rows.map(({ query, answer }) => [query, answer as LookedUpAddress | null]));
    },

    /** What has no answer yet, the oldest first. */
    async listOpen(limit: number): Promise<string[]> {
      const rows = await queries
        .where({ answeredAt: null })
        .orderBy([(each) => each.createdAt.asc(), (each) => each.query.asc()])
        .limit(limit)
        .all();
      return rows.map(({ query }) => query);
    },

    async answer(query: string, answer: LookedUpAddress | null, answeredAt: Date): Promise<void> {
      await queries
        .where({ query })
        .updateFirst({ answer: answer as unknown as Row["answer"], answeredAt });
    },

    countAnsweredSince: async (since: Date): Promise<number> =>
      (
        await queries
          .where((each) => each.answeredAt.gte(since))
          .select("id")
          .all()
      ).length,
  };
}

export type AddressQueryRepository = ReturnType<typeof createAddressQueryRepository>;
