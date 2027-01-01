import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import type { Queries } from "./client.ts";

/** Somebody who may log in once they have a password; see `passwords.ts`. */
export type User = Scalars<Models.public_User>;
export type UserRole = User["role"];

export interface UserInput {
  /** In lower case. */
  username: string;
  name: string;
  role: UserRole;
}

export function createUserRepository(db: Queries) {
  const users = db.orm.public.User;

  return {
    get: (id: string): Promise<User | null> => users.first({ id }),

    getByUsername: (username: string): Promise<User | null> => users.first({ username }),

    /** Fails with `sqlState` 23505 if somebody has the user name already. */
    create: async (input: UserInput): Promise<User> =>
      // The top-level domain "invalid" never exists, so nobody else can own the address.
      await users.create({ ...input, email: `${input.username}@users.invalid` }),

    list: async (): Promise<User[]> =>
      await users.orderBy([(user) => user.name.asc(), (user) => user.username.asc()]).all(),

    /** Changes the role and returns whether it was another one before. */
    async setRole(id: string, role: UserRole): Promise<boolean> {
      return (
        (await users
          .where({ id })
          .where((user) => user.role.neq(role))
          .updateAndCount({ role })) > 0
      );
    },

    /** Locks a user since this moment, or unlocks with `null`; returns whether that changed it. */
    async setLocked(id: string, lockedAt: Date | null): Promise<boolean> {
      return (
        (await users
          .where({ id })
          .where((user) => (lockedAt ? user.lockedAt.isNull() : user.lockedAt.isNotNull()))
          .updateAndCount({ lockedAt })) > 0
      );
    },
  };
}

export type UserRepository = ReturnType<typeof createUserRepository>;
