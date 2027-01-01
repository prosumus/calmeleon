import type { RuleSet } from "@calmeleon/core";
import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import type { Queries } from "./client.ts";

type Row = Scalars<Models.public_RuleSet>;

/** One version of the rules. Its document never changes. */
export interface StoredRuleSet extends Omit<Row, "document"> {
  /** As it was saved. Units it names may have been deleted since. */
  document: RuleSet;
}

const fromRow = (row: Row): StoredRuleSet => ({
  ...row,
  // Written by createDraft, so the shape is known.
  document: row.document as unknown as RuleSet,
});

export function createRuleSetRepository(db: Queries) {
  const ruleSets = db.orm.public.RuleSet;

  return {
    /** Saves a new version, which does nothing until it is activated. Check it with `parseRuleSet`. */
    async createDraft(
      document: RuleSet,
      createdById: string | null = null,
    ): Promise<StoredRuleSet> {
      // An interface is not assignable to a JSON type, although this one holds only JSON.
      const json = document as unknown as Row["document"];
      return fromRow(await ruleSets.create({ document: json, createdById }));
    },

    async get(id: string): Promise<StoredRuleSet | null> {
      const row = await ruleSets.first({ id });
      return row && fromRow(row);
    },

    /** All versions, newest first. */
    async list(): Promise<StoredRuleSet[]> {
      return (await ruleSets.orderBy((ruleSet) => ruleSet.version.desc()).all()).map(fromRow);
    },

    /** The version in use, or `null` if none has been activated yet. */
    async getActive(): Promise<StoredRuleSet | null> {
      const row = await ruleSets.first({ status: "active" });
      return row && fromRow(row);
    },

    /** Puts a version into use and archives the one before. Returns `null` if it does not exist. */
    async activate(id: string, activatedAt: Date): Promise<StoredRuleSet | null> {
      return db.transaction(async (tx) => {
        // Two activations at the same time would both try to become the only active version.
        await tx.execute(
          tx.raw.sql`SELECT pg_advisory_xact_lock(hashtext('RuleSet activation'))`
            .affectedCount()
            .build(),
        );
        const versions = tx.orm.public.RuleSet;
        if (!(await versions.first({ id }))) return null;
        await versions.where({ status: "active" }).updateAndCount({ status: "archived" });
        const row = await versions.where({ id }).updateFirst({ status: "active", activatedAt });
        return row && fromRow(row);
      });
    },
  };
}

export type RuleSetRepository = ReturnType<typeof createRuleSetRepository>;
