import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import type { Queries } from "./client.ts";

/** What an admin decided about a text for the place. Without `placeId` it means no place. */
export type StoredPlaceDecision = Scalars<Models.public_PlaceDecision>;

export function createPlaceDecisionRepository(db: Queries) {
  const decisions = db.orm.public.PlaceDecision;

  return {
    get: (id: string): Promise<StoredPlaceDecision | null> => decisions.first({ id }),

    /** All decisions, newest first. */
    list: async (): Promise<StoredPlaceDecision[]> =>
      await decisions
        .orderBy([(decision) => decision.updatedAt.desc(), (decision) => decision.id.asc()])
        .all(),

    /** Stores a decision, replacing an earlier one about the same text. */
    async decide({
      text,
      ...decision
    }: Pick<
      StoredPlaceDecision,
      "text" | "original" | "placeId" | "decidedById"
    >): Promise<StoredPlaceDecision> {
      return decisions.upsert({
        create: { text, ...decision },
        update: decision,
        conflictOn: ["text"],
      });
    },

    /** Returns `false` if there was no such decision. */
    async delete(id: string): Promise<boolean> {
      return (await decisions.where({ id }).deleteAndCount()) > 0;
    },
  };
}

export type PlaceDecisionRepository = ReturnType<typeof createPlaceDecisionRepository>;
