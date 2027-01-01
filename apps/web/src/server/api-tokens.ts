import { randomBytes } from "node:crypto";

import { type Access, authorize, isAllowed } from "@calmeleon/core";
import type { ApiToken, Database } from "@calmeleon/db";

import { NotFoundError } from "./errors.ts";
import { hashApiToken } from "./identity.ts";

/** Lets people and secret scanners recognise a token. */
const PREFIX = "calmeleon_";

/** Own tokens; admins see all. */
export async function listApiTokens(database: Database, access: Access): Promise<ApiToken[]> {
  const tokens = await database.apiTokens.list(access.isAdmin ? undefined : access.userId);
  return tokens.filter(({ userId }) => isAllowed(access, "read", { type: "ApiToken", userId }));
}

/** Creates a token for the user. `secret` is not stored and cannot be shown again. */
export async function createApiToken(
  database: Database,
  access: Access,
  { name, expiresAt }: { name: string; expiresAt: Date | null },
): Promise<{ token: ApiToken; secret: string }> {
  const { userId } = access;
  authorize(access, "create", { type: "ApiToken", userId });
  const secret = PREFIX + randomBytes(32).toString("base64url");
  return database.transaction(async ({ apiTokens, auditLog }) => {
    const tokenHash = hashApiToken(secret);
    const token = await apiTokens.create({ userId, name, tokenHash, expiresAt });
    await auditLog.record({
      actorId: userId,
      action: "api-token.created",
      targetType: "ApiToken",
      targetId: token.id,
      details: { name },
    });
    return { token, secret };
  });
}

/** Ends a token for good. */
export async function revokeApiToken(
  database: Database,
  access: Access,
  tokenId: string,
  now: Date,
): Promise<void> {
  const token = await database.apiTokens.get(tokenId);
  if (!token) throw new NotFoundError("The token does not exist");
  authorize(access, "delete", { type: "ApiToken", userId: token.userId });
  await database.transaction(async ({ apiTokens, auditLog }) => {
    if (!(await apiTokens.revoke(tokenId, now))) return;
    await auditLog.record({
      actorId: access.userId,
      action: "api-token.revoked",
      targetType: "ApiToken",
      targetId: tokenId,
      details: { name: token.name, userId: token.userId },
    });
  });
}
