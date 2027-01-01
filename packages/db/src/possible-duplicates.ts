import type { PossibleDuplicate } from "@calmeleon/core";
import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import type { Queries } from "./client.ts";

/** Two source events that may be the same and wait for an editor. */
export type StoredPossibleDuplicate = Scalars<Models.public_PossibleDuplicate>;

const BATCH = 500;

const keyOf = ({ firstId, secondId }: PossibleDuplicate) => `${firstId} ${secondId}`;

export function createPossibleDuplicateRepository(db: Queries) {
  const pairs = db.orm.public.PossibleDuplicate;

  return {
    get: (id: string): Promise<StoredPossibleDuplicate | null> => pairs.first({ id }),

    /** The most similar first. */
    list: async (): Promise<StoredPossibleDuplicate[]> =>
      await pairs.orderBy([(pair) => pair.similarity.desc(), (pair) => pair.id.asc()]).all(),

    /** Makes the list equal to the given one. A pair that stays keeps its ID. */
    async replaceAll(wanted: readonly PossibleDuplicate[]): Promise<void> {
      const missing = new Map(wanted.map((pair) => [keyOf(pair), pair]));
      const gone: string[] = [];
      for (const { id, ...stored } of await pairs.all()) {
        const pair = missing.get(keyOf(stored));
        if (!pair) {
          gone.push(id);
          continue;
        }
        missing.delete(keyOf(stored));
        const { reason, rule, similarity } = pair;
        if (stored.reason !== reason || stored.rule !== rule || stored.similarity !== similarity) {
          await pairs.where({ id }).updateAndCount({ reason, rule, similarity });
        }
      }
      if (gone.length > 0) await pairs.where((pair) => pair.id.in(gone)).deleteAndCount();
      const added = [...missing.values()];
      for (let at = 0; at < added.length; at += BATCH) {
        await pairs.createAndCount(added.slice(at, at + BATCH));
      }
    },
  };
}

export type PossibleDuplicateRepository = ReturnType<typeof createPossibleDuplicateRepository>;
