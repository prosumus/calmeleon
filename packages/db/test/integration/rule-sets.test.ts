import { randomUUID } from "node:crypto";

import { createRuleEngine, parseRuleSet, parseRuleSetYaml, unitPaths } from "@calmeleon/core";
import type { RuleSet } from "@calmeleon/core";
import { afterAll, beforeAll, expect, test } from "vitest";

import { openDatabase, type Database } from "../../src/index.ts";
import { sourceEvent } from "../support/events.ts";
import { startTestDatabase, type TestDatabase } from "../support/test-database.ts";

// Only one rule set is active in a database, so the tests share it and must not run concurrently.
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

const at = (day: number) => new Date(Date.UTC(2027, 0, day));
const empty: RuleSet = { version: 1 };

test("no version is active at first", async () => {
  await db.ruleSets.createDraft(empty);
  expect(await db.ruleSets.getActive()).toBeNull();
});

test("one version is active at a time, and an older one can return", async () => {
  const first = await db.ruleSets.createDraft(empty);
  const second = await db.ruleSets.createDraft({ version: 1, filter: [] });
  expect(first).toMatchObject({ status: "draft", activatedAt: null, document: empty });
  expect(second.version).toBeGreaterThan(first.version);

  const active = await db.ruleSets.activate(first.id, at(1));
  expect(active).toMatchObject({ id: first.id, status: "active", activatedAt: at(1) });
  expect(await db.ruleSets.getActive()).toEqual(active);

  await db.ruleSets.activate(second.id, at(2));
  expect(await db.ruleSets.get(first.id)).toMatchObject({ status: "archived" });
  expect(await db.ruleSets.getActive()).toMatchObject({ id: second.id });

  await db.ruleSets.activate(first.id, at(3));
  expect(await db.ruleSets.getActive()).toMatchObject({ id: first.id, activatedAt: at(3) });

  // A version that does not exist leaves the active one in use.
  expect(await db.ruleSets.activate(randomUUID(), at(4))).toBeNull();
  expect(await db.ruleSets.get(randomUUID())).toBeNull();
  expect(await db.ruleSets.getActive()).toMatchObject({ id: first.id });
});

test("activations at the same time leave exactly one active version", async () => {
  const drafts = await Promise.all(Array.from({ length: 5 }, () => db.ruleSets.createDraft(empty)));
  await Promise.all(drafts.map(({ id }) => db.ruleSets.activate(id, at(1))));

  const versions = await Promise.all(drafts.map(({ id }) => db.ruleSets.get(id)));
  expect(versions.map((version) => version?.status).toSorted()).toEqual([
    "active",
    ...Array<string>(4).fill("archived"),
  ]);
});

test("stored events get the expected unit after a rule set is activated", async () => {
  const city = await db.orgUnits.create({ slug: "city", name: "City", parentId: null });
  const music = await db.orgUnits.create({ slug: "music", name: "Music", parentId: city.id });
  const library = await db.orgUnits.create({ slug: "library", name: "Library", parentId: city.id });
  const source = await db.sources.create({
    slug: "city-feed",
    name: "City feed",
    url: "https://example.org/feed.ics",
    ownerUnitId: city.id,
    defaultUnitId: city.id,
  });
  const events = {
    jazz: { title: "Konzert: Jazz im Park", categories: ["Jazz"] },
    reading: { title: "City: Lesung", categories: [] },
    market: { title: "Wochenmarkt", categories: [] },
    internal: { title: "Sitzung (intern)", categories: [] },
    festival: { title: "Internationales Winterfest", categories: [] },
  };
  for (const [uid, changes] of Object.entries(events)) {
    const event = sourceEvent({ uid, organizer: null, ...changes });
    await db.sourceEvents.upsert({ sourceId: source.id, event, contentHash: "1" });
  }
  const before = await db.sourceEvents.listBySource(source.id);

  const assign = async () => {
    const paths = unitPaths(await db.orgUnits.list());
    const active = await db.ruleSets.getActive();
    const engine = createRuleEngine(active?.document ?? empty, {
      units: paths.keys(),
      defaultUnits: new Map([["city-feed", "city"]]),
    });
    const stored = await db.sourceEvents.listBySource(source.id);
    return Object.fromEntries(
      stored.map(({ event }) => {
        const { droppedBy, unit } = engine.apply({ event, source: source.slug });
        return [event.uid, droppedBy ? "dropped" : unit && paths.get(unit)];
      }),
    );
  };

  const yaml = `
version: 1
filter:
  - name: Internal
    when: { title: { containsWord: intern } }
    action: drop
transform:
  - name: Prefix
    when: { source: { equals: city-feed } }
    set: { title: { replace: "^City: ", with: "" } }
organiser:
  - name: Jazz
    when: { expression: 'categories.exists(c, c == "Jazz")' }
    unit: city/music
  - name: Readings
    when: { title: { equals: lesung } }
    unit: { expression: '"city/" + "library"' }
`;
  const units = [...unitPaths(await db.orgUnits.list()).keys()];
  const parsed = parseRuleSetYaml(yaml, { units });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.problems));
  const draft = await db.ruleSets.createDraft(parsed.ruleSet);

  // A draft has no effect.
  await db.ruleSets.activate((await db.ruleSets.createDraft(empty)).id, at(1));
  expect(new Set(Object.values(await assign()))).toEqual(new Set([city.id]));

  await db.ruleSets.activate(draft.id, at(2));
  expect(await assign()).toEqual({
    jazz: music.id,
    reading: library.id,
    market: city.id,
    internal: "dropped",
    festival: city.id,
  });

  // What was stored still passes the check, and the source events are as they were delivered.
  const active = await db.ruleSets.getActive();
  expect(parseRuleSet(active?.document, { units })).toEqual(parsed);
  expect(await db.sourceEvents.listBySource(source.id)).toEqual(before);
});
