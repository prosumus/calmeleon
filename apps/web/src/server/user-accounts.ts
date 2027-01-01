import { type Access, authorize } from "@calmeleon/core";
import type { Database, User } from "@calmeleon/db";

import { NotFoundError, OwnAccountError, UsernameTakenError } from "./errors.ts";
import { createPasswordLink } from "./passwords.ts";

/** A user with the secret of a new link, which cannot be shown again. */
export interface UserWithLink {
  username: string;
  secret: string;
}

/** Creates a user without rights, who sets the password with the link. */
export async function createUser(
  database: Database,
  access: Access,
  input: { username: string; name: string },
  now: Date,
): Promise<UserWithLink> {
  authorize(access, "create", { type: "User" });
  const username = input.username.toLowerCase();
  if (await database.users.getByUsername(username)) {
    throw new UsernameTakenError("The user name is taken");
  }
  return database.transaction(async (repositories) => {
    const { id } = await repositories.users.create({ username, name: input.name, role: "user" });
    await repositories.auditLog.record({
      actorId: access.userId,
      action: "user.created",
      targetType: "User",
      targetId: id,
      details: { username },
    });
    return { username, secret: await createPasswordLink(repositories, id, now) };
  });
}

/** Takes the password away, logs the user out everywhere, and makes a link for a new password. */
export async function resetPassword(
  database: Database,
  access: Access,
  userId: string,
  now: Date,
): Promise<UserWithLink> {
  const { username } = await getOther(database, access, userId);
  if (username === null) throw new NotFoundError("The user has no user name");
  return database.transaction(async (repositories) => {
    const { passwords, sessions, auditLog } = repositories;
    await passwords.delete(userId);
    await sessions.deleteByUser(userId);
    await auditLog.record({
      actorId: access.userId,
      action: "user.password-reset",
      targetType: "User",
      targetId: userId,
    });
    return { username, secret: await createPasswordLink(repositories, userId, now) };
  });
}

/** Locks a user, which ends all access at once, or unlocks them again. */
export async function setUserLocked(
  database: Database,
  access: Access,
  { userId, isLocked }: { userId: string; isLocked: boolean },
  now: Date,
): Promise<void> {
  await getOther(database, access, userId);
  await database.transaction(async ({ users, sessions, passwordLinks, auditLog }) => {
    if (!(await users.setLocked(userId, isLocked ? now : null))) return;
    if (isLocked) {
      await sessions.deleteByUser(userId);
      await passwordLinks.delete(userId);
    }
    await auditLog.record({
      actorId: access.userId,
      action: isLocked ? "user.locked" : "user.unlocked",
      targetType: "User",
      targetId: userId,
    });
  });
}

/** Another user than the one who asks, so that admins cannot lock themselves out. */
async function getOther(database: Database, access: Access, userId: string): Promise<User> {
  authorize(access, "update", { type: "User" });
  if (userId === access.userId) throw new OwnAccountError("Only other admins may do this");
  const user = await database.users.get(userId);
  if (!user) throw new NotFoundError("The user does not exist");
  return user;
}
