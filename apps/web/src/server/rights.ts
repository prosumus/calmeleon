import { type Access, authorize } from "@calmeleon/core";
import type { Database, User, UserRole } from "@calmeleon/db";

import { NotFoundError, OwnAccountError } from "./errors.ts";

export interface UserWithRights {
  user: User;
  /** Whether the user has chosen a password yet. */
  hasPassword: boolean;
  /** The units given to the user, without those below them. */
  unitIds: string[];
}

/** All users with their rights, by name. */
export async function listUsersWithRights(
  database: Database,
  access: Access,
): Promise<UserWithRights[]> {
  authorize(access, "read", { type: "User" });
  const [users, memberships, withPassword] = await Promise.all([
    database.users.list(),
    database.unitMemberships.list(),
    database.passwords.listUserIds(),
  ]);
  const byUser = Map.groupBy(memberships, ({ userId }) => userId);
  return users.map((user) => ({
    user,
    hasPassword: withPassword.includes(user.id),
    unitIds: (byUser.get(user.id) ?? []).map(({ unitId }) => unitId),
  }));
}

export async function getUserWithRights(
  database: Database,
  access: Access,
  userId: string,
): Promise<UserWithRights | null> {
  authorize(access, "read", { type: "User" });
  const user = await database.users.get(userId);
  if (!user) return null;
  const [memberships, hash] = await Promise.all([
    database.unitMemberships.listByUser(userId),
    database.passwords.getHash(userId),
  ]);
  return {
    user,
    hasPassword: hash !== null,
    unitIds: memberships.map(({ unitId }) => unitId),
  };
}

/** Lets a user edit a unit and everything below it. Repeating it changes nothing. */
export async function grantRight(
  database: Database,
  access: Access,
  { userId, unitId }: { userId: string; unitId: string },
): Promise<void> {
  authorize(access, "update", { type: "User" });
  await database.transaction(async ({ users, orgUnits, unitMemberships, auditLog }) => {
    if (!(await users.get(userId))) throw new NotFoundError("The user does not exist");
    if (!(await orgUnits.get(unitId))) throw new NotFoundError("The unit does not exist");
    const isNew = await unitMemberships.grant({ userId, unitId, grantedById: access.userId });
    if (!isNew) return;
    await auditLog.record({
      actorId: access.userId,
      action: "user.right-granted",
      targetType: "User",
      targetId: userId,
      details: { unitId },
    });
  });
}

/** Takes a right back. It ends with the next request of the user. */
export async function withdrawRight(
  database: Database,
  access: Access,
  { userId, unitId }: { userId: string; unitId: string },
): Promise<void> {
  authorize(access, "update", { type: "User" });
  await database.transaction(async ({ unitMemberships, auditLog }) => {
    if (!(await unitMemberships.withdraw(userId, unitId))) return;
    await auditLog.record({
      actorId: access.userId,
      action: "user.right-withdrawn",
      targetType: "User",
      targetId: userId,
      details: { unitId },
    });
  });
}

/** Makes a user an admin, or an admin a normal user again. */
export async function changeRole(
  database: Database,
  access: Access,
  { userId, role }: { userId: string; role: UserRole },
): Promise<void> {
  authorize(access, "update", { type: "User" });
  if (userId === access.userId) throw new OwnAccountError("Admins cannot change their own role");
  await database.transaction(async ({ users, auditLog }) => {
    if (!(await users.get(userId))) throw new NotFoundError("The user does not exist");
    if (!(await users.setRole(userId, role))) return;
    await auditLog.record({
      actorId: access.userId,
      action: "user.role-changed",
      targetType: "User",
      targetId: userId,
      details: { role },
    });
  });
}
