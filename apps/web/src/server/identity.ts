import { createHash } from "node:crypto";

import { type Access, createAccess } from "@calmeleon/core";
import type { Database, User } from "@calmeleon/db";

import type { Auth } from "./auth.ts";

/** Who sends a request, and what they may do. */
export interface Identity {
  user: User;
  access: Access;
}

/** The form in which API tokens are stored. They are random, so a plain hash is enough. */
export const hashApiToken = (secret: string) =>
  createHash("sha256").update(secret).digest("base64url");

/**
 * Reads the rights of a user, or returns `null` for a locked one. Nothing is cached, so that a
 * withdrawn right ends at once.
 */
export async function identityOf(database: Database, userId: string): Promise<Identity | null> {
  const [user, unitIds] = await Promise.all([
    database.users.get(userId),
    database.unitMemberships.listEditableUnitIds(userId),
  ]);
  if (!user || user.lockedAt) return null;
  const access = createAccess({ userId, isAdmin: user.role === "admin", unitIds });
  return { user, access };
}

/**
 * Finds out who sends a request: the owner of the API token in `Authorization`, or else the user
 * who is logged in. A request with a token that is not valid comes from nobody.
 */
export async function identify(
  { database, auth }: { database: Database; auth: Auth },
  headers: Headers,
  now: Date,
): Promise<Identity | null> {
  const authorization = headers.get("authorization") ?? "";
  // Anything else, such as "Basic", is meant for a server in front of this one.
  if (/^Bearer\b/i.test(authorization)) {
    const secret = /^Bearer +(\S+)$/i.exec(authorization)?.[1];
    const token = secret && (await database.apiTokens.use(hashApiToken(secret), now));
    return token ? identityOf(database, token.userId) : null;
  }
  const session = await auth.api.getSession({ headers });
  return session && identityOf(database, session.user.id);
}
