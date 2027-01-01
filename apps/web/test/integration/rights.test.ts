import { randomUUID } from "node:crypto";

import { type Access, AccessDeniedError, authorize, isAllowed } from "@calmeleon/core";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { createApiToken, listApiTokens, revokeApiToken } from "../../src/server/api-tokens.ts";
import { type Auth, createAuth } from "../../src/server/auth.ts";
import { readAuthSettings } from "../../src/server/auth-settings.ts";
import { NotFoundError, OwnRoleError } from "../../src/server/errors.ts";
import { identify, identityOf } from "../../src/server/identity.ts";
import { startLogin } from "../../src/server/login.ts";
import {
  changeRole,
  getUserWithRights,
  grantRight,
  listUsersWithRights,
  withdrawRight,
} from "../../src/server/rights.ts";
import { type LoginEnvironment, startLoginEnvironment } from "../support/login-environment.ts";

// The service functions against a real database.
const appUrl = "http://127.0.0.1:1";
const now = new Date("2027-02-01T12:00:00Z");

let environment: LoginEnvironment;
let db: LoginEnvironment["database"];
let auth: Auth;

beforeAll(async () => {
  environment = await startLoginEnvironment(appUrl);
  db = environment.database;
  auth = createAuth(db, readAuthSettings(environment.env)!);
});
afterAll(() => environment?.stop());

async function accessOf(userId: string): Promise<Access> {
  const identity = await identityOf(db, userId);
  if (!identity) throw new Error("no such user");
  return identity.access;
}
const createUser = (role: "user" | "admin" = "user") =>
  environment.databaseServer.addUser({ role });
const createAdmin = async () => accessOf(await createUser("admin"));
const createUnit = (parentId: string | null = null) =>
  db.orgUnits.create({ slug: `test-${randomUUID()}`, name: "Unit", parentId });
const actionsOn = async (type: string, id: string) =>
  (await db.auditLog.listByTarget(type, id)).map(({ action }) => action).toSorted();

/** root > unit > child, and root > sibling. */
async function createTree() {
  const root = await createUnit();
  const unit = await createUnit(root.id);
  return { root, unit, child: await createUnit(unit.id), sibling: await createUnit(root.id) };
}
const mayEditEventOf = (access: Access, unit: { id: string }) =>
  isAllowed(access, "update", { type: "Event", unitId: unit.id });

describe("rights on units", () => {
  test("open the unit and everything below it, and end at once", async () => {
    const admin = await createAdmin();
    const userId = await createUser();
    const { root, unit, child, sibling } = await createTree();

    await grantRight(db, admin, { userId, unitId: unit.id });
    const editor = await accessOf(userId);
    expect([root, unit, child, sibling].map((each) => mayEditEventOf(editor, each))).toEqual([
      false,
      true,
      true,
      false,
    ]);
    expect(() => authorize(editor, "update", { type: "Event", unitId: sibling.id })).toThrow(
      AccessDeniedError,
    );

    await withdrawRight(db, admin, { userId, unitId: unit.id });
    expect(mayEditEventOf(await accessOf(userId), unit)).toBe(false);
  });

  test("follow a unit that moves", async () => {
    const admin = await createAdmin();
    const userId = await createUser();
    const { unit, child, sibling } = await createTree();
    await grantRight(db, admin, { userId, unitId: unit.id });

    await db.orgUnits.update(child.id, { parentId: sibling.id });

    expect(mayEditEventOf(await accessOf(userId), child)).toBe(false);
  });

  test("are listed with their users", async () => {
    const admin = await createAdmin();
    const userId = await createUser();
    const { unit } = await createTree();
    await grantRight(db, admin, { userId, unitId: unit.id });

    const expected = { user: await db.users.get(userId), unitIds: [unit.id] };
    expect(await getUserWithRights(db, admin, userId)).toEqual(expected);
    const users = await listUsersWithRights(db, admin);
    expect(users).toContainEqual(expected);
    expect(users).toContainEqual({ user: await db.users.get(admin.userId), unitIds: [] });
    expect(await getUserWithRights(db, admin, randomUUID())).toBeNull();
  });

  test("and roles are changed once and logged once", async () => {
    const admin = await createAdmin();
    const userId = await createUser();
    const right = { userId, unitId: (await createUnit()).id };

    for (const change of [grantRight, withdrawRight]) {
      await change(db, admin, right);
      await change(db, admin, right);
    }
    await changeRole(db, admin, { userId, role: "admin" });
    await changeRole(db, admin, { userId, role: "admin" });

    expect((await accessOf(userId)).isAdmin).toBe(true);
    expect(await actionsOn("User", userId)).toEqual([
      "user.right-granted",
      "user.right-withdrawn",
      "user.role-changed",
    ]);
  });

  test("need an existing user and unit", async () => {
    const admin = await createAdmin();
    const [userId, unit] = [await createUser(), await createUnit()];
    const missing = randomUUID();

    await expect(grantRight(db, admin, { userId, unitId: missing })).rejects.toThrow(NotFoundError);
    await expect(grantRight(db, admin, { userId: missing, unitId: unit.id })).rejects.toThrow(
      NotFoundError,
    );
    await expect(changeRole(db, admin, { userId: missing, role: "admin" })).rejects.toThrow(
      NotFoundError,
    );
  });

  test("are for admins only, also for an editor of the unit", async () => {
    const admin = await createAdmin();
    const userId = await createUser();
    const unit = await createUnit();
    await grantRight(db, admin, { userId, unitId: unit.id });
    const editor = await accessOf(userId);
    const right = { userId: await createUser(), unitId: unit.id };

    for (const attempt of [
      () => listUsersWithRights(db, editor),
      () => getUserWithRights(db, editor, userId),
      () => grantRight(db, editor, right),
      () => withdrawRight(db, editor, { userId, unitId: unit.id }),
      () => changeRole(db, editor, { userId, role: "admin" }),
    ]) {
      await expect(attempt()).rejects.toThrow(AccessDeniedError);
    }
    expect((await accessOf(right.userId)).unitIds).toEqual([]);
    expect((await accessOf(userId)).isAdmin).toBe(false);
  });
});

test("an admin cannot give up the own role", async () => {
  const admin = await createAdmin();

  await expect(changeRole(db, admin, { userId: admin.userId, role: "user" })).rejects.toThrow(
    OwnRoleError,
  );
  expect((await accessOf(admin.userId)).isAdmin).toBe(true);
});

describe("API tokens", () => {
  const input = { name: "Website", expiresAt: null };
  const identifyBy = (authorization: string, at = now) =>
    identify({ database: db, auth }, new Headers({ authorization }), at);

  test("act for their owner, with the rights the owner has at that moment", async () => {
    const admin = await createAdmin();
    const userId = await createUser();
    const { unit, sibling } = await createTree();
    await grantRight(db, admin, { userId, unitId: unit.id });
    const { secret } = await createApiToken(db, await accessOf(userId), input);

    const identity = await identifyBy(`Bearer ${secret}`);
    expect(identity).toMatchObject({ user: { id: userId }, access: { isAdmin: false } });
    expect(mayEditEventOf(identity!.access, unit)).toBe(true);
    expect(mayEditEventOf(identity!.access, sibling)).toBe(false);

    await withdrawRight(db, admin, { userId, unitId: unit.id });
    expect((await identifyBy(`Bearer ${secret}`))?.access.unitIds).toEqual([]);
  });

  test("end when they are revoked or expire", async () => {
    const access = await accessOf(await createUser());
    const { token, secret } = await createApiToken(db, access, input);
    await revokeApiToken(db, access, token.id, now);
    await revokeApiToken(db, access, token.id, now);
    expect(await identifyBy(`Bearer ${secret}`)).toBeNull();
    expect(await actionsOn("ApiToken", token.id)).toEqual([
      "api-token.created",
      "api-token.revoked",
    ]);

    const expiring = await createApiToken(db, access, { ...input, expiresAt: now });
    expect(
      await identifyBy(`Bearer ${expiring.secret}`, new Date(now.getTime() - 1)),
    ).not.toBeNull();
    expect(await identifyBy(`Bearer ${expiring.secret}`)).toBeNull();
  });

  test.each(["Bearer calmeleon_wrong", "Bearer", "Basic YTpi", ""])(
    "%o belongs to nobody",
    async (authorization) => {
      expect(await identifyBy(authorization)).toBeNull();
    },
  );

  test("are stored without the secret", async () => {
    const access = await accessOf(await createUser());
    const { token, secret } = await createApiToken(db, access, input);

    expect(secret).toMatch(/^calmeleon_[\w-]{43}$/);
    const stored = [token, await listApiTokens(db, access)];
    const log = await db.auditLog.listByTarget("ApiToken", token.id);
    expect(JSON.stringify([stored, log])).not.toContain(secret);
  });

  test("are seen and revoked by their owner and by admins", async () => {
    const admin = await createAdmin();
    const [owner, other] = [await accessOf(await createUser()), await accessOf(await createUser())];
    const { token } = await createApiToken(db, owner, input);

    expect(await listApiTokens(db, owner)).toEqual([token]);
    expect(await listApiTokens(db, other)).toEqual([]);
    expect(await listApiTokens(db, admin)).toContainEqual(token);

    await expect(revokeApiToken(db, other, token.id, now)).rejects.toThrow(AccessDeniedError);
    await expect(revokeApiToken(db, admin, randomUUID(), now)).rejects.toThrow(NotFoundError);
    await revokeApiToken(db, admin, token.id, now);
    expect(await listApiTokens(db, owner)).toMatchObject([{ id: token.id, revokedAt: now }]);
  });
});

test("nobody is logged in without a cookie, and a deleted user has no rights", async () => {
  expect(await identify({ database: db, auth }, new Headers(), now)).toBeNull();
  expect(await identityOf(db, randomUUID())).toBeNull();
});

test("the login says when the identity provider cannot be reached", async () => {
  const settings = { ...readAuthSettings(environment.env)!, issuer: "http://127.0.0.1:9" };
  const response = await startLogin(
    { settings, auth: createAuth(db, settings) },
    new Headers(),
    "/admin",
  );

  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe(`${appUrl}/login?error=unavailable`);
});

test("only one copy of Better Auth's core is installed, or its checks would not run", async () => {
  const fromWeb = import.meta.resolve("better-auth");
  const fromDb = import.meta.resolve("@calmeleon/db");
  const { createRequire } = await import("node:module");
  const core = (from: string) => createRequire(from).resolve("@better-auth/core");

  expect(core(fromWeb)).toBe(core(fromDb));
});
