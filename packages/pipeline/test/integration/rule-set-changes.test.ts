import { NO_FURTHER_FIELDS, type RuleSet, type SourceEvent } from "@calmeleon/core";
import { openDatabase, type Database } from "@calmeleon/db";
import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import { activateRuleSet, previewRuleSet, publishEvents } from "../../src/index.ts";

let server: TestDatabase;
let database: Database;
let unitId: string;

const now = new Date("2027-03-01T12:00:00Z");
const TABLES = [
  "Event",
  "EventOccurrence",
  "PossibleDuplicate",
  "RuleSet",
  "SourceEvent",
  "MatchDecision",
  "AuditLog",
];

beforeAll(async () => {
  server = await startTestDatabase();
  database = openDatabase({ url: server.url });
  const unit = (slug: string, parentId: string | null) =>
    database.orgUnits.create({ slug, name: slug, parentId });
  unitId = (await unit("example-org", null)).id;
  await unit("music", unitId);
});
afterAll(async () => {
  await database?.close();
  await server?.stop();
});

// Two sources with the same concert, and one more event in each.
beforeEach(async () => {
  for (const { id } of await database.sources.list()) await database.sources.delete(id);
  await server.execute(`DELETE FROM "RuleSet"`);
  for (const [slug, other] of [
    ["one", "Internal meeting"],
    ["two", "Chess"],
  ] as const) {
    const source = await database.sources.create({
      slug,
      name: slug,
      url: "https://example.org/feed.ics",
      ownerUnitId: unitId,
    });
    for (const title of ["Concert", other]) {
      const event: SourceEvent = {
        uid: title,
        recurrenceId: null,
        title,
        description: null,
        location: null,
        organizer: null,
        contact: null,
        categories: [],
        url: null,
        status: "confirmed",
        visibility: "public",
        time: { allDay: true, startsOn: "2027-04-01", endsOn: "2027-04-02" },
        recurrence: null,
        ...NO_FURTHER_FIELDS,
        raw: "",
      };
      await database.sourceEvents.upsert({ sourceId: source.id, event, contentHash: "1" });
    }
  }
  await publishEvents(database, now);
});

const rules: RuleSet = {
  version: 1,
  filter: [{ name: "Internal", when: { title: { contains: "internal" } }, action: "drop" }],
  organiser: [{ name: "Music", when: { title: { contains: "chess" } }, unit: "example-org/music" }],
  duplicates: [{ name: "Same title", require: { title: "equal" }, verdict: "merge" }],
};
const save = async (document: RuleSet) => (await database.ruleSets.createDraft(document)).id;
const activate = (id: string) =>
  database.transaction((repositories) => activateRuleSet(repositories, id, now));

/** Everything in the database that the pipeline or a rule set could touch. */
async function snapshot() {
  const contents: unknown[] = [];
  for (const table of TABLES)
    contents.push(await server.execute(`SELECT * FROM "${table}" ORDER BY id`));
  return contents;
}
const shown = async () =>
  (await database.events.listAll())
    .filter(({ withdrawnAt }) => !withdrawnAt)
    .map(({ id, title }) => ({ id, title }))
    .toSorted((a, b) => (a.id < b.id ? -1 : 1));

test("a preview lists what changes and leaves the database as it is", async () => {
  const id = await save(rules);
  const before = await snapshot();

  expect(await previewRuleSet(database, id, now)).toMatchObject({
    dropped: [{ title: "Internal meeting" }],
    restored: [],
    reassigned: [{ event: { title: "Chess", unit: null }, unit: "example-org/music" }],
    merged: [{ event: { title: "Concert" }, from: [{ title: "Concert" }, { title: "Concert" }] }],
    split: [],
    changed: [],
    possibleDuplicates: { before: 0, after: 0 },
    failures: [],
  });
  expect(await snapshot()).toEqual(before);
});

test("activating a version does what its preview said, and the version before can return", async () => {
  const [first, second] = [await save({ version: 1 }), await save(rules)];
  expect(await activate(first)).toMatchObject({
    status: "activated",
    published: { added: [], changed: [], withdrawn: [] },
  });
  const before = await shown();
  expect(before).toHaveLength(4);

  expect(await activate(second)).toMatchObject({
    status: "activated",
    ruleSet: { id: second, status: "active", activatedAt: now },
  });
  expect((await shown()).map(({ title }) => title).toSorted()).toEqual(["Chess", "Concert"]);
  expect(await previewRuleSet(database, first, now)).toMatchObject({
    dropped: [],
    restored: [{ title: "Internal meeting" }],
    reassigned: [{ unit: null }],
    merged: [],
    split: [{ into: [{ title: "Concert" }, { title: "Concert" }] }],
  });

  await activate(first);
  // The same events with the same IDs as before
  expect(await shown()).toEqual(before);
  expect(await database.ruleSets.list()).toMatchObject([
    { id: second, status: "archived" },
    { id: first, status: "active" },
  ]);
});

test("a version that names a deleted unit cannot be activated", async () => {
  const unit = await database.orgUnits.create({ slug: "gone", name: "Gone", parentId: null });
  const active = await save(rules);
  await activate(active);
  const id = await save({
    version: 1,
    organiser: [{ name: "Gone", when: { title: { exists: true } }, unit: "gone" }],
  });
  await database.orgUnits.delete(unit.id);
  const before = await snapshot();

  expect(await activate(id)).toMatchObject({
    status: "invalid",
    problems: [{ code: "unknown-unit", path: ["organiser", 0, "unit"] }],
  });
  expect(await snapshot()).toEqual(before);
});

test("a version that does not exist has no preview and cannot be activated", async () => {
  expect(await previewRuleSet(database, unitId, now)).toBeNull();
  expect(await activate(unitId)).toEqual({ status: "not-found" });
});
