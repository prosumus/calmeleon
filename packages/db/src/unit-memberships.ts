import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import type { Queries } from "./client.ts";

/** The right of a user to edit a unit and everything below it. */
export type UnitMembership = Scalars<Models.public_UnitMembership>;

export function createUnitMembershipRepository(db: Queries) {
  const memberships = db.orm.public.UnitMembership;

  return {
    list: async (): Promise<UnitMembership[]> => await memberships.all(),

    listByUser: async (userId: string): Promise<UnitMembership[]> =>
      await memberships.where({ userId }).all(),

    /** Gives a right and returns whether it is new. */
    async grant(input: { userId: string; unitId: string; grantedById: string }): Promise<boolean> {
      const rows = await db.query(
        db.raw.sql`
          INSERT INTO "UnitMembership" (id, "userId", "unitId", "grantedById", "createdAt", "updatedAt")
          VALUES (gen_random_uuid(), ${input.userId}::uuid, ${input.unitId}::uuid,
            ${input.grantedById}::uuid, now(), now())
          ON CONFLICT ("userId", "unitId") DO NOTHING
          RETURNING id`
          .returnsRow({ id: "pg/uuid@1" })
          .build(),
      );
      return rows.length > 0;
    },

    /** Withdraws a right and returns whether it existed. */
    async withdraw(userId: string, unitId: string): Promise<boolean> {
      return (await memberships.where({ userId, unitId }).deleteAndCount()) > 0;
    },

    /** IDs of all units a user may edit: those they were given and everything below. */
    async listEditableUnitIds(userId: string): Promise<string[]> {
      const rows = await db.query(
        db.raw.sql`
          WITH RECURSIVE editable AS (
            SELECT "unitId" AS id FROM "UnitMembership" WHERE "userId" = ${userId}::uuid
            UNION
            SELECT child.id FROM "OrgUnit" child JOIN editable ON child."parentId" = editable.id
          )
          SELECT id FROM editable`
          .returnsRow({ id: "pg/uuid@1" })
          .build(),
      );
      return rows.map((row) => row.id);
    },
  };
}

export type UnitMembershipRepository = ReturnType<typeof createUnitMembershipRepository>;
