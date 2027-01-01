import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import type { Queries } from "./client.ts";
import { orderedPair } from "./ordered-pair.ts";

/** An editor's "same" or "different" for two source events. `updatedAt` is the time of it. */
export type MatchDecision = Scalars<Models.public_MatchDecision>;

export interface MatchDecisionInput {
  /** IDs of the two source events, in any order. */
  sourceEventIds: [string, string];
  verdict: MatchDecision["verdict"];
  /** Why the pair was on the list, if it was. */
  reason?: MatchDecision["reason"];
  /** `null` if the user does not exist any more. */
  decidedById: string | null;
}

export function createMatchDecisionRepository(db: Queries) {
  const decisions = db.orm.public.MatchDecision;

  return {
    get: (id: string): Promise<MatchDecision | null> => decisions.first({ id }),

    /** All decisions, newest first. */
    list: async (): Promise<MatchDecision[]> =>
      await decisions
        .orderBy([(decision) => decision.updatedAt.desc(), (decision) => decision.id.asc()])
        .all(),

    /** Stores a decision, replacing an earlier one on the same pair. */
    async decide({
      sourceEventIds,
      verdict,
      reason = null,
      decidedById,
    }: MatchDecisionInput): Promise<MatchDecision> {
      const pair = orderedPair(sourceEventIds);
      return decisions.upsert({
        create: { ...pair, verdict, reason, decidedById },
        update: { verdict, reason, decidedById },
        conflictOn: ["firstId", "secondId"],
      });
    },

    /** How often editors agreed with what was found for this reason. */
    async countByReason(
      reason: NonNullable<MatchDecision["reason"]>,
    ): Promise<{ same: number; different: number }> {
      const [row] = await db.query(
        db.raw.sql`
          SELECT count(*) FILTER (WHERE verdict = 'same')::int AS same,
            count(*) FILTER (WHERE verdict = 'different')::int AS different
          FROM "MatchDecision" WHERE reason = ${reason}::text`
          .returnsRow({ same: "pg/int4@1", different: "pg/int4@1" })
          .build(),
      );
      return row ?? { same: 0, different: 0 };
    },

    /** Leaves the pair to the rules again. Returns `false` if there was no decision. */
    async withdraw(sourceEventIds: [string, string]): Promise<boolean> {
      return (await decisions.where(orderedPair(sourceEventIds)).deleteAndCount()) > 0;
    },
  };
}

export type MatchDecisionRepository = ReturnType<typeof createMatchDecisionRepository>;
