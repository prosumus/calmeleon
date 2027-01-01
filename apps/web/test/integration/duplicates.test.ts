import { randomUUID } from "node:crypto";

import { type Access, AccessDeniedError, createAccess } from "@calmeleon/core";
import { type Database, openDatabase } from "@calmeleon/db";
import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import {
  decideDuplicate,
  listDecisions,
  listPossibleDuplicates,
  undoDecision,
} from "../../src/server/duplicates.ts";
import { NotFoundError } from "../../src/server/errors.ts";
import { addPossibleDuplicates } from "../support/possible-duplicates.ts";

let server: TestDatabase;
let db: Database;
let units: { city: string; school: string };
let admin: Access;
const now = new Date("2027-02-01T12:00:00Z");

beforeAll(async () => {
  server = await startTestDatabase();
  db = openDatabase({ url: server.url });
  const createUnit = (slug: string) => db.orgUnits.create({ slug, name: slug, parentId: null });
  units = { city: (await createUnit("city")).id, school: (await createUnit("school")).id };
  admin = await accessOf([], true);
});
afterAll(async () => {
  await db?.close();
  await server?.stop();
});
beforeEach(async () => {
  for (const { id } of await db.sources.list()) await db.sources.delete(id);
  await addPossibleDuplicates(db, units);
});

const accessOf = async (unitIds: string[], isAdmin = false) =>
  createAccess({ userId: await server.addUser(), isAdmin, unitIds });
const publishedTitles = async () =>
  (await db.events.listAll())
    .filter(({ withdrawnAt }) => !withdrawnAt)
    .map(({ title }) => title)
    .toSorted();

test("lists pairs with both events, the most similar first", async () => {
  const { items, count } = await listPossibleDuplicates(db, admin, 50);
  expect(count).toBe(2);
  expect(
    items.map(({ first, second }) => [first.event.title, second.event.title].toSorted()),
  ).toEqual([
    ["Klavierkurs A1", "Klavierkurs B1"],
    ["Sommerkonzert der Musikschule im Park", "Sommerkonzert im Park"],
  ]);
  const sides = [items[0]!.first, items[0]!.second].toSorted((a, b) =>
    a.event.title!.localeCompare(b.event.title!),
  );
  expect(sides).toMatchObject([
    { sourceName: "Stadtkalender", unitId: units.city },
    { sourceName: "Kalender der Musikschule", unitId: units.school },
  ]);

  expect(await listPossibleDuplicates(db, admin, 1)).toMatchObject({ items: [{}], count: 2 });
});

test("a decision takes effect at once, and so does undoing it", async () => {
  const before = await publishedTitles();
  expect(before).toHaveLength(4);
  const [, concert] = (await listPossibleDuplicates(db, admin, 50)).items;

  await decideDuplicate(db, admin, { pairId: concert!.id, verdict: "same" }, now);
  expect(await publishedTitles()).toHaveLength(3);
  expect((await listPossibleDuplicates(db, admin, 50)).count).toBe(1);
  const [decision] = (await listDecisions(db, admin, 50)).items;
  expect(decision).toMatchObject({
    verdict: "same",
    reason: concert!.reason,
    decidedById: admin.userId,
  });

  await undoDecision(db, admin, { decisionId: decision!.id }, now);
  expect(await publishedTitles()).toEqual(before);
  expect((await listPossibleDuplicates(db, admin, 50)).count).toBe(2);
  expect(await listDecisions(db, admin, 50)).toEqual({ items: [], count: 0 });

  const log = await db.auditLog.listByTarget("MatchDecision", decision!.id);
  expect(log).toMatchObject([
    { action: "duplicate.same", actorId: admin.userId },
    { action: "duplicate.undone", actorId: admin.userId },
  ]);
});

test("needs rights on the units of both events", async () => {
  const pairId = (await listPossibleDuplicates(db, admin, 50)).items[0]!.id;
  const input = { pairId, verdict: "different" } as const;

  const cityOnly = await accessOf([units.city]);
  expect(await listPossibleDuplicates(db, cityOnly, 50)).toEqual({ items: [], count: 0 });
  await expect(decideDuplicate(db, cityOnly, input, now)).rejects.toThrow(AccessDeniedError);
  expect(await db.matchDecisions.list()).toEqual([]);

  const both = await accessOf([units.city, units.school]);
  expect((await listPossibleDuplicates(db, both, 50)).count).toBe(2);
  await decideDuplicate(db, both, input, now);
  const [decision] = (await listDecisions(db, both, 50)).items;
  expect(await listDecisions(db, cityOnly, 50)).toEqual({ items: [], count: 0 });
  await expect(undoDecision(db, cityOnly, { decisionId: decision!.id }, now)).rejects.toThrow(
    AccessDeniedError,
  );
});

test("a pair or a decision that is gone is an error", async () => {
  const pairId = randomUUID();
  await expect(decideDuplicate(db, admin, { pairId, verdict: "same" }, now)).rejects.toThrow(
    NotFoundError,
  );
  await expect(undoDecision(db, admin, { decisionId: randomUUID() }, now)).rejects.toThrow(
    NotFoundError,
  );
});
