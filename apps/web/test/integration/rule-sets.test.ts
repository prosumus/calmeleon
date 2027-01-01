import { randomUUID } from "node:crypto";

import { AccessDeniedError, createAccess } from "@calmeleon/core";
import { type Database, openDatabase } from "@calmeleon/db";
import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";
import { afterAll, beforeAll, expect, test } from "vitest";

import { NotFoundError } from "../../src/server/errors.ts";
import {
  activateRuleSet,
  getRuleSet,
  listRuleSets,
  openRuleEditor,
  previewRuleSet,
  saveRuleSet,
} from "../../src/server/rule-sets.ts";

let server: TestDatabase;
let db: Database;
const now = new Date("2027-02-01T12:00:00Z");
const document = { version: 1 };

beforeAll(async () => {
  server = await startTestDatabase();
  db = openDatabase({ url: server.url });
});
afterAll(async () => {
  await db?.close();
  await server?.stop();
});

const accessOf = async (role: "user" | "admin") =>
  createAccess({
    userId: await server.addUser({ role }),
    isAdmin: role === "admin",
    unitIds: [],
  });
const actionsOn = async (id: string) =>
  (await db.auditLog.listByTarget("RuleSet", id)).map(({ action, details }) => ({
    action,
    details,
  }));

test("admins save, preview and activate versions, and go back to an older one", async () => {
  const admin = await accessOf("admin");
  const save = async () => {
    const result = await saveRuleSet(db, admin, document);
    if (result.status !== "saved") throw new Error("not saved");
    return result.ruleSet;
  };
  const [first, second] = [await save(), await save()];
  expect(first).toMatchObject({ status: "draft", createdById: admin.userId });

  expect(await previewRuleSet(db, admin, first.id, now)).toMatchObject({ dropped: [] });
  for (const { id } of [first, second, first]) {
    expect(await activateRuleSet(db, admin, id, now)).toMatchObject({ status: "activated" });
  }
  expect(await listRuleSets(db, admin)).toMatchObject([
    { id: second.id, status: "archived" },
    { id: first.id, status: "active" },
  ]);
  expect(await actionsOn(first.id)).toEqual([
    { action: "rule-set.created", details: null },
    { action: "rule-set.activated", details: { previousId: null } },
    { action: "rule-set.activated", details: { previousId: second.id } },
  ]);
});

test("a faulty document is not saved, and its problems are returned", async () => {
  const admin = await accessOf("admin");
  const before = await listRuleSets(db, admin);
  expect(await saveRuleSet(db, admin, { version: 1, filters: [] })).toMatchObject({
    status: "invalid",
    problems: [{ code: "unknown-key", path: ["filters"] }],
  });
  expect(await listRuleSets(db, admin)).toEqual(before);
});

test("a version that does not exist is an error", async () => {
  const admin = await accessOf("admin");
  await expect(previewRuleSet(db, admin, randomUUID(), now)).rejects.toThrow(NotFoundError);
  await expect(activateRuleSet(db, admin, randomUUID(), now)).rejects.toThrow(NotFoundError);
});

test("the editor starts from a newer draft, else from the rules in use, or from a given version", async () => {
  const admin = await accessOf("admin");
  const save = async () => {
    const result = await saveRuleSet(db, admin, document);
    if (result.status !== "saved") throw new Error("not saved");
    return result.ruleSet.id;
  };
  const baseId = async (version?: unknown) =>
    (await openRuleEditor(db, admin, version))?.base?.id ?? null;
  const [first, second] = [await save(), await save()];
  expect(await baseId()).toBe(second);
  await activateRuleSet(db, admin, second, now);
  expect(await baseId()).toBe(second);
  expect(await baseId(first)).toBe(first);

  for (const unknown of [randomUUID(), "x", ["a", "b"]]) {
    expect(await openRuleEditor(db, admin, unknown)).toBeNull();
    expect(await getRuleSet(db, admin, unknown)).toBeNull();
  }
  expect(await getRuleSet(db, admin, first)).toMatchObject({ id: first, status: "draft" });
});

test("the editor gets the names of the sources, but not their links", async () => {
  const unit = await db.orgUnits.create({ slug: "city", name: "City", parentId: null });
  await db.sources.create({
    slug: "feed",
    name: "Feed",
    url: "https://example.org/secret.ics",
    ownerUnitId: unit.id,
  });
  const editor = await openRuleEditor(db, await accessOf("admin"));
  expect(editor?.sources).toEqual([{ slug: "feed", name: "Feed" }]);
  expect(editor?.units).toMatchObject([{ slug: "city" }]);
});

test("editors may not even see the rules", async () => {
  const editor = await accessOf("user");
  for (const attempt of [
    () => listRuleSets(db, editor),
    () => getRuleSet(db, editor, randomUUID()),
    () => openRuleEditor(db, editor),
    () => saveRuleSet(db, editor, document),
    () => previewRuleSet(db, editor, randomUUID(), now),
    () => activateRuleSet(db, editor, randomUUID(), now),
  ]) {
    await expect(attempt()).rejects.toThrow(AccessDeniedError);
  }
});
