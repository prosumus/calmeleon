import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import type { Queries } from "./client.ts";

/** Somebody who has logged in at least once. The login creates and updates users. */
export type User = Scalars<Models.public_User>;
export type UserRole = User["role"];

export function createUserRepository(db: Queries) {
  const users = db.orm.public.User;

  return {
    get: (id: string): Promise<User | null> => users.first({ id }),

    list: async (): Promise<User[]> =>
      await users.orderBy([(user) => user.name.asc(), (user) => user.email.asc()]).all(),

    /** Changes the role and returns whether it was another one before. */
    async setRole(id: string, role: UserRole): Promise<boolean> {
      return (
        (await users
          .where({ id })
          .where((user) => user.role.neq(role))
          .updateAndCount({ role })) > 0
      );
    },
  };
}

export type UserRepository = ReturnType<typeof createUserRepository>;
