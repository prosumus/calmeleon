import type { Address } from "@calmeleon/core";
import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import type { Queries } from "./client.ts";

/** An organisation or sub-unit. */
export type OrgUnit = Scalars<Models.public_OrgUnit>;

export interface OrgUnitInput
  extends Partial<Address>, Partial<Pick<OrgUnit, "email" | "phone" | "website">> {
  /** Lower-case letters, digits and single hyphens; unique below one parent. */
  slug: string;
  name: string;
  /** `null` for an organisation. */
  parentId: string | null;
}

/** A unit would become its own ancestor. */
export class OrgUnitCycleError extends Error {
  override name = "OrgUnitCycleError";
}

export function createOrgUnitRepository(db: Queries) {
  const units = db.orm.public.OrgUnit;

  return {
    create: (input: OrgUnitInput): Promise<OrgUnit> => units.create(input),

    get: (id: string): Promise<OrgUnit | null> => units.first({ id }),

    /** All units. The tree is small, so callers build paths and levels from this list. */
    list: async (): Promise<OrgUnit[]> => await units.orderBy((unit) => unit.name.asc()).all(),

    /** Changes the given fields and returns the unit, or `null` if it does not exist. */
    async update(id: string, changes: Partial<OrgUnitInput>): Promise<OrgUnit | null> {
      const { parentId } = changes;
      if (!parentId) return units.where({ id }).updateFirst(changes);

      return db.transaction(async (tx) => {
        // Two moves at the same time could form a cycle that neither of them sees.
        await tx.execute(
          tx.raw.sql`SELECT pg_advisory_xact_lock(hashtext('OrgUnit tree'))`
            .affectedCount()
            .build(),
        );
        const subtree = await createOrgUnitRepository(tx).listSubtreeIds(id);
        if (subtree.includes(parentId)) {
          throw new OrgUnitCycleError(`Unit ${id} cannot be moved below itself`);
        }
        return tx.orm.public.OrgUnit.where({ id }).updateFirst(changes);
      });
    },

    /** Deletes a unit. Fails while it has sub-units, sources or published calendars. */
    async delete(id: string): Promise<boolean> {
      return (await units.where({ id }).deleteAndCount()) > 0;
    },

    /** IDs of the unit and everything below it; empty if it does not exist. */
    async listSubtreeIds(id: string): Promise<string[]> {
      const rows = await db.query(
        db.raw.sql`
          WITH RECURSIVE subtree AS (
            SELECT id FROM "OrgUnit" WHERE id = ${id}::uuid
            UNION
            SELECT child.id FROM "OrgUnit" child JOIN subtree ON child."parentId" = subtree.id
          )
          SELECT id FROM subtree`
          .returnsRow({ id: "pg/uuid@1" })
          .build(),
      );
      return rows.map((row) => row.id);
    },
  };
}

export type OrgUnitRepository = ReturnType<typeof createOrgUnitRepository>;
