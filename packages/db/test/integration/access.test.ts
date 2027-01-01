import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { openDatabase, type Database } from "../../src/index.ts";
import { startTestDatabase, type TestDatabase } from "../support/test-database.ts";

let server: TestDatabase;
let db: Database;

beforeAll(async () => {
  server = await startTestDatabase();
  db = openDatabase({ url: server.url });
});
afterAll(async () => {
  await db?.close();
  await server?.stop();
});

const createUnit = (parentId: string | null = null) =>
  db.orgUnits.create({ slug: `test-${randomUUID()}`, name: "Unit", parentId });

describe("users", () => {
  test("are listed by name and read one by one", async () => {
    const second = await server.addUser({ name: "B" });
    const first = await server.addUser({ name: "A" });

    const ids = (await db.users.list()).map(({ id }) => id);
    expect(ids.indexOf(first)).toBeLessThan(ids.indexOf(second));
    expect(await db.users.get(first)).toMatchObject({ id: first, name: "A", role: "user" });
    expect(await db.users.get(randomUUID())).toBeNull();
  });

  test("change their role once", async () => {
    const id = await server.addUser();

    expect(await db.users.setRole(id, "admin")).toBe(true);
    expect(await db.users.setRole(id, "admin")).toBe(false);
    expect(await db.users.get(id)).toMatchObject({ role: "admin" });
    expect(await db.users.setRole(randomUUID(), "admin")).toBe(false);
  });
});

describe("the local login", () => {
  const now = new Date("2027-02-01T12:00:00Z");
  const later = new Date("2027-02-02T12:00:00Z");
  const newUser = () =>
    db.users.create({ username: `p${randomUUID()}`, name: "Somebody", role: "user" });

  test("finds users by their name, which is unique", async () => {
    const user = await newUser();

    expect(await db.users.getByUsername(user.username!)).toEqual(user);
    expect(await db.users.getByUsername(randomUUID())).toBeNull();
    await expect(
      db.users.create({ username: user.username!, name: "Another", role: "user" }),
    ).rejects.toMatchObject({ sqlState: "23505" });
  });

  test("locks and unlocks a user once", async () => {
    const { id } = await newUser();

    expect(await db.users.setLocked(id, now)).toBe(true);
    expect(await db.users.setLocked(id, later)).toBe(false);
    expect(await db.users.get(id)).toMatchObject({ lockedAt: now });
    expect(await db.users.setLocked(id, null)).toBe(true);
    expect(await db.users.setLocked(id, null)).toBe(false);
  });

  test("keeps one password per user", async () => {
    const [{ id }, other] = [await newUser(), await newUser()];
    expect(await db.passwords.getHash(id)).toBeNull();

    await db.passwords.set(id, "first");
    await db.passwords.set(id, "second");
    expect(await db.passwords.getHash(id)).toBe("second");
    const ids = await db.passwords.listUserIds();
    expect(ids.filter((each) => each === id)).toHaveLength(1);
    expect(ids).not.toContain(other.id);

    await db.passwords.delete(id);
    expect(await db.passwords.getHash(id)).toBeNull();
  });

  test("accepts the latest link of a user, once and in time", async () => {
    const { id } = await newUser();
    const [first, second] = [randomUUID(), randomUUID()];
    await db.passwordLinks.replace(id, first, later);
    await db.passwordLinks.replace(id, second, later);

    expect(await db.passwordLinks.use(first, now)).toBeNull();
    expect(await db.passwordLinks.use(second, later)).toBeNull();
    expect(await db.passwordLinks.use(second, now)).toBe(id);
    expect(await db.passwordLinks.use(second, now)).toBeNull();

    await db.passwordLinks.replace(id, first, later);
    await db.passwordLinks.delete(id);
    expect(await db.passwordLinks.use(first, now)).toBeNull();
  });
});

describe("rights on units", () => {
  async function createEditor() {
    const [root, grantedById, userId] = [
      await createUnit(),
      await server.addUser({ role: "admin" }),
      await server.addUser(),
    ];
    const unit = await createUnit(root.id);
    const child = await createUnit(unit.id);
    const sibling = await createUnit(root.id);
    const grant = (unitId: string) => db.unitMemberships.grant({ userId, unitId, grantedById });
    return { root, unit, child, sibling, userId, grantedById, grant };
  }
  const editable = async (userId: string) =>
    (await db.unitMemberships.listEditableUnitIds(userId)).toSorted();

  test("are given once and withdrawn once", async () => {
    const { unit, userId, grantedById, grant } = await createEditor();

    expect(await grant(unit.id)).toBe(true);
    expect(await grant(unit.id)).toBe(false);
    const granted = [expect.objectContaining({ userId, unitId: unit.id, grantedById })];
    expect(await db.unitMemberships.listByUser(userId)).toEqual(granted);
    expect(await db.unitMemberships.list()).toEqual(expect.arrayContaining(granted));

    expect(await db.unitMemberships.withdraw(userId, unit.id)).toBe(true);
    expect(await db.unitMemberships.withdraw(userId, unit.id)).toBe(false);
    expect(await editable(userId)).toEqual([]);
  });

  test("include everything below a unit, but nothing beside or above it", async () => {
    const { unit, child, sibling, userId, grant } = await createEditor();

    await grant(unit.id);
    expect(await editable(userId)).toEqual([unit.id, child.id].toSorted());

    await grant(child.id);
    await grant(sibling.id);
    expect(await editable(userId)).toEqual([unit.id, child.id, sibling.id].toSorted());
  });

  test("follow a unit that is moved", async () => {
    const { unit, child, sibling, userId, grant } = await createEditor();
    await grant(unit.id);

    await db.orgUnits.update(child.id, { parentId: sibling.id });
    expect(await editable(userId)).toEqual([unit.id]);

    await db.orgUnits.update(sibling.id, { parentId: unit.id });
    expect(await editable(userId)).toEqual([unit.id, child.id, sibling.id].toSorted());
  });
});

describe("API tokens", () => {
  const now = new Date("2027-02-01T12:00:00Z");
  const later = (ms: number) => new Date(now.getTime() + ms);

  async function createToken(expiresAt: Date | null = null) {
    const userId = await server.addUser();
    const tokenHash = randomUUID();
    const token = await db.apiTokens.create({ userId, name: "Website", tokenHash, expiresAt });
    return { userId, tokenHash, token };
  }

  test("are found by their hash, which is never returned", async () => {
    const { userId, tokenHash, token } = await createToken();

    expect(token).toMatchObject({ userId, name: "Website", revokedAt: null, lastUsedAt: null });
    expect(await db.apiTokens.use(tokenHash, now)).toMatchObject({ id: token.id });
    expect(await db.apiTokens.use(randomUUID(), now)).toBeNull();
    for (const shown of [token, await db.apiTokens.get(token.id)]) {
      expect(shown).not.toHaveProperty("tokenHash");
    }
  });

  test("are listed for one user or for all", async () => {
    const [{ userId, token }, other] = [await createToken(), await createToken()];

    expect(await db.apiTokens.list(userId)).toEqual([token]);
    expect(await db.apiTokens.list()).toEqual(expect.arrayContaining([token, other.token]));
    expect(await db.apiTokens.get(randomUUID())).toBeNull();
  });

  test("note their last use to the minute", async () => {
    const { tokenHash, token } = await createToken();
    const lastUsedAt = async () => (await db.apiTokens.get(token.id))?.lastUsedAt;

    await db.apiTokens.use(tokenHash, now);
    await db.apiTokens.use(tokenHash, later(59_999));
    expect(await lastUsedAt()).toEqual(now);

    await db.apiTokens.use(tokenHash, later(60_000));
    expect(await lastUsedAt()).toEqual(later(60_000));
  });

  test("end when they expire or are revoked", async () => {
    const expiring = await createToken(later(1000));
    expect(await db.apiTokens.use(expiring.tokenHash, later(999))).not.toBeNull();
    expect(await db.apiTokens.use(expiring.tokenHash, later(1000))).toBeNull();

    const revoked = await createToken();
    expect(await db.apiTokens.revoke(revoked.token.id, now)).toBe(true);
    expect(await db.apiTokens.revoke(revoked.token.id, later(1))).toBe(false);
    expect(await db.apiTokens.get(revoked.token.id)).toMatchObject({ revokedAt: now });
    expect(await db.apiTokens.use(revoked.tokenHash, now)).toBeNull();
  });
});

test("the audit log keeps what happened to an object", async () => {
  const actorId = await server.addUser();
  const target = { targetType: "User", targetId: randomUUID() };
  await db.auditLog.record({
    actorId,
    action: "right.granted",
    ...target,
    details: { unitId: "1" },
  });
  await db.auditLog.record({ actorId: null, action: "user.role-changed", ...target });

  const entries = await db.auditLog.listByTarget(target.targetType, target.targetId);
  expect(entries).toHaveLength(2);
  expect(entries).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ actorId, action: "right.granted", details: { unitId: "1" } }),
      expect.objectContaining({ actorId: null, action: "user.role-changed", details: null }),
    ]),
  );
});

test("the latest entries of the audit log come first", async () => {
  for (const action of ["unit.created", "unit.deleted"]) {
    await db.auditLog.record({ actorId: null, action, targetType: "OrgUnit", targetId: "1" });
  }

  const actions = (await db.auditLog.listLatest(2)).map(({ action }) => action);
  expect(actions).toEqual(["unit.deleted", "unit.created"]);
  expect(await db.auditLog.listLatest(1)).toHaveLength(1);
});
