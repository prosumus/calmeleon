import { createHash, randomBytes } from "node:crypto";

import { type Access, authorize } from "@calmeleon/core";
import type { Repositories } from "@calmeleon/db";
import { hashPassword, verifyPassword } from "better-auth/crypto";

import { signIn } from "./auth.ts";
import { LoginError, NotFoundError } from "./errors.ts";
import type { Runtime } from "./runtime.ts";

const LINK_DAYS = 7;

// The secret of a link is random, so a plain hash is enough.
const hashLink = (secret: string) => createHash("sha256").update(secret).digest("base64url");

/** Makes a new link for a user and returns its secret, which is not stored. */
export async function createPasswordLink(
  { passwordLinks }: Repositories,
  userId: string,
  now: Date,
): Promise<string> {
  const secret = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + LINK_DAYS * 24 * 60 * 60 * 1000);
  await passwordLinks.replace(userId, hashLink(secret), expiresAt);
  return secret;
}

/** Stores a password and ends whatever gave access before: links, and sessions except one. */
export async function storePassword(
  { passwords, passwordLinks, sessions, auditLog }: Repositories,
  userId: string,
  {
    hash,
    actorId,
    keptSessionId,
  }: { hash: string; actorId: string | null; keptSessionId?: string },
): Promise<void> {
  await passwords.set(userId, hash);
  await passwordLinks.delete(userId);
  await sessions.deleteByUser(userId, keptSessionId);
  await auditLog.record({
    actorId,
    action: "user.password-set",
    targetType: "User",
    targetId: userId,
  });
}

/** Sets the password of whoever has the link, and logs them in. The link works once. */
export async function setPasswordByLink(
  { database, auth, limits }: Runtime,
  headers: Headers,
  { secret, password }: { secret: string; password: string },
  now: Date,
): Promise<void> {
  const isRight = await limits.guard(headers, null, async () => {
    const hash = await hashPassword(password);
    const username = await database.transaction(async (repositories) => {
      const userId = await repositories.passwordLinks.use(hashLink(secret), now);
      const user = userId === null ? null : await repositories.users.get(userId);
      if (!user?.username || user.lockedAt) return null;
      await storePassword(repositories, user.id, { hash, actorId: user.id });
      return user.username;
    });
    return username !== null && signIn(auth, headers, { username, password });
  });
  if (!isRight) throw new LoginError("link");
}

/** Changes the own password. All sessions of the user end, except the one in `headers`. */
export async function changeOwnPassword(
  { database, auth, limits }: Runtime,
  access: Access,
  headers: Headers,
  { current, password }: { current: string; password: string },
): Promise<void> {
  const { userId } = access;
  authorize(access, "update", { type: "Password", userId });
  const user = await database.users.get(userId);
  const currentHash = await database.passwords.getHash(userId);
  if (!user?.username || currentHash === null) throw new NotFoundError("There is no password");
  const { username } = user;

  const isRight = await limits.guard(headers, username, () =>
    verifyPassword({ hash: currentHash, password: current }),
  );
  if (!isRight) throw new LoginError("wrongPassword");

  const hash = await hashPassword(password);
  const session = await auth.api.getSession({ headers });
  await database.transaction((repositories) =>
    storePassword(repositories, userId, {
      hash,
      actorId: userId,
      ...(session ? { keptSessionId: session.session.id } : {}),
    }),
  );
}
