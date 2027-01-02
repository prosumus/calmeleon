import { NO_FURTHER_FIELDS, NO_ADDRESS, type RuleSet, type SourceEvent } from "@calmeleon/core";
import { openDatabase, type Database, type Source } from "@calmeleon/db";
import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

import { publishEvents } from "../../src/index.ts";

// The pipeline always works on everything that is stored, so each test starts without sources.
let server: TestDatabase;
let database: Database;
let unitId: string;

const now = new Date("2027-03-01T12:00:00Z");
const publish = () => publishEvents(database, now);

const rules: RuleSet = {
  version: 1,
  organiser: [{ name: "Jazz", when: { title: { contains: "jazz" } }, unit: "example-org/music" }],
  duplicates: [
    {
      name: "Similar title",
      require: { start: "equal", title: { similarity: 0.9, numbers: "equal" } },
      verdict: "merge",
    },
    {
      name: "Somewhat similar title",
      require: { start: "equal", title: { similarity: 0.6 } },
      verdict: "review",
    },
  ],
};
async function activate(document: RuleSet) {
  const { id } = await database.ruleSets.createDraft(document);
  await database.ruleSets.activate(id, now);
}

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
beforeEach(async () => {
  for (const { id } of await database.sources.list()) await database.sources.delete(id);
  await publish();
  await activate(rules);
  expect(await database.events.listAll()).toEqual([]);
});

const createSource = (slug: string, priority = 0) =>
  database.sources.create({
    slug,
    name: slug,
    url: "https://example.org/feed.ics",
    ownerUnitId: unitId,
    priority,
  });

async function store(source: Source, uid: string, changes: Partial<SourceEvent> = {}) {
  const event: SourceEvent = {
    uid,
    recurrenceId: null,
    title: "Concert",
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
    raw: "BEGIN:VEVENT\r\nEND:VEVENT",
    ...changes,
  };
  return database.sourceEvents.upsert({ sourceId: source.id, event, contentHash: "1" });
}

const eventIdOf = async ({ id }: { id: string }) =>
  (await database.sourceEvents.get(id))?.eventId ?? null;
const shown = async () =>
  (await database.events.listAll()).filter(({ withdrawnAt }) => !withdrawnAt);

describe("overlapping sources", () => {
  test("give one event, and repeating the run changes nothing", async () => {
    const [low, high] = [await createSource("low"), await createSource("high", 1)];
    const a = await store(low, "a", { title: "Jazz concert", location: "Town hall" });
    const b = await store(high, "b", { title: "Jazz Concert!" });
    await store(high, "c", { title: "Jazz concert 2" });

    const summary = await publish();
    expect(summary).toMatchObject({ changed: [], withdrawn: [], possibleDuplicates: 1 });
    expect(summary.added).toHaveLength(2);

    const id = (await eventIdOf(a))!;
    expect(await eventIdOf(b)).toBe(id);
    expect(await database.events.get(id)).toMatchObject({
      title: "Jazz Concert!",
      location: "Town hall",
      allDay: true,
      startsOn: "2027-04-01",
      endsOn: "2027-04-02",
      // Midnight in Berlin, in summer time
      startsAt: new Date("2027-03-31T22:00:00Z"),
      endsAt: new Date("2027-04-01T22:00:00Z"),
      timeZone: "Europe/Berlin",
      originId: b.id,
      withdrawnAt: null,
    });
    const music = (await database.orgUnits.list()).find(({ slug }) => slug === "music");
    expect((await database.events.get(id))?.unitId).toBe(music?.id);

    const before = [await database.events.listAll(), await database.possibleDuplicates.list()];
    expect(await publish()).toMatchObject({ added: [], changed: [], withdrawn: [] });
    expect([await database.events.listAll(), await database.possibleDuplicates.list()]).toEqual(
      before,
    );
  });

  test("change their event without changing its ID", async () => {
    const source = await createSource("one");
    const a = await store(source, "a");
    await publish();
    const id = await eventIdOf(a);

    await store(source, "a", { title: "Concert in the park" });
    expect(await publish()).toMatchObject({ added: [], changed: [id], withdrawn: [] });
    expect(await database.events.listAll()).toMatchObject([{ id, title: "Concert in the park" }]);
  });
});

test("a rule can merge events at one place that the sources write differently", async () => {
  const place = { aliases: [], ...NO_ADDRESS };
  const land = await database.places.create({
    ...place,
    kind: "country",
    name: "Land",
    parentId: null,
  });
  const town = await database.places.create({
    ...place,
    kind: "city",
    name: "Oldtown",
    parentId: land.id,
  });
  const hall = await database.places.create({
    ...place,
    kind: "building",
    name: "Town hall",
    parentId: town.id,
    address: "Market 1",
  });
  await activate({
    version: 1,
    duplicates: [{ name: "Place", require: { place: "equal" }, verdict: "merge" }],
  });
  const [one, two] = [await createSource("one"), await createSource("two")];
  const a = await store(one, "a", { title: "Jazz", location: "Town hall, Oldtown" });
  const b = await store(two, "b", { title: "An evening with the band", location: "Market 1" });
  const c = await store(one, "c", { title: "Market", location: "Oldtown" });
  const d = await store(two, "d", { title: "Run", location: "Oldtown" });
  await publish();

  expect(await eventIdOf(a)).toBe(await eventIdOf(b));
  expect((await database.events.get((await eventIdOf(a))!))?.placeId).toBe(hall.id);
  // The same town says nothing.
  expect(await eventIdOf(c)).not.toBe(await eventIdOf(d));
});

describe("decisions of editors", () => {
  test("merge and split events; both keep their IDs, also after further runs", async () => {
    const [one, two] = [await createSource("one"), await createSource("two")];
    const a = await store(one, "a", { title: "Jazz in town" });
    const b = await store(two, "b", { title: "An evening with the big band" });
    await publish();
    const ids = [await eventIdOf(a), await eventIdOf(b)];
    expect(new Set(ids).size).toBe(2);

    const pair: [string, string] = [b.id, a.id];
    await database.matchDecisions.decide({
      sourceEventIds: pair,
      verdict: "same",
      decidedById: null,
    });
    expect((await publish()).withdrawn).toHaveLength(1);
    await store(one, "a", { title: "Jazz in the town" });
    await publish();
    const merged = await eventIdOf(a);
    expect(ids).toContain(merged);
    expect(await eventIdOf(b)).toBe(merged);
    expect(await shown()).toHaveLength(1);

    await database.matchDecisions.withdraw(pair);
    expect((await publish()).added).toHaveLength(1);
    expect([await eventIdOf(a), await eventIdOf(b)]).toEqual(ids);
  });

  test("keep apart what a rule would merge, and end the review", async () => {
    const [one, two] = [await createSource("one"), await createSource("two")];
    const a = await store(one, "a");
    const b = await store(two, "b");
    const c = await store(two, "c", { title: "Concerts x" });
    await publish();
    expect(await eventIdOf(a)).toBe(await eventIdOf(b));
    const [pair] = await database.possibleDuplicates.list();
    expect(pair).toMatchObject({ rule: "Somewhat similar title", reason: "rule" });

    for (const other of [b, c]) {
      await database.matchDecisions.decide({
        sourceEventIds: [a.id, other.id],
        verdict: "different",
        decidedById: null,
      });
    }
    await publish();
    expect(await eventIdOf(a)).not.toBe(await eventIdOf(b));
    expect(await database.possibleDuplicates.list()).toEqual([]);
  });
});

describe("an event that is gone", () => {
  test("is withdrawn and returns with its ID", async () => {
    const source = await createSource("one");
    const a = await store(source, "a");
    await publish();
    const id = await eventIdOf(a);

    await database.sourceEvents.markRemoved([a.id], now);
    expect(await publish()).toMatchObject({ withdrawn: [id] });
    expect(await database.events.listAll()).toMatchObject([{ id, withdrawnAt: now }]);
    expect(await eventIdOf(a)).toBeNull();
    expect(await publish()).toMatchObject({ added: [], changed: [], withdrawn: [] });

    await store(source, "a");
    expect(await publish()).toMatchObject({ added: [id], withdrawn: [] });
    expect(await database.events.listAll()).toMatchObject([{ id, withdrawnAt: null }]);
  });

  test("is deleted with its source, unless another source has it too", async () => {
    const [one, two] = [await createSource("one"), await createSource("two")];
    await store(one, "a");
    await store(one, "only here", { title: "Chess" });
    const b = await store(two, "b");
    await publish();
    const id = await eventIdOf(b);

    await database.sources.delete(one.id);
    await publish();
    expect(await database.events.listAll()).toMatchObject([{ id }]);
  });
});

test("changed occurrences are events of their series and keep their IDs", async () => {
  const source = await createSource("one");
  const recurrence = { rules: ["FREQ=WEEKLY;COUNT=3"], additional: [], excluded: [] };
  const change = { recurrenceId: "2027-04-08", title: "Concert outside" };
  const series = await store(source, "a", { recurrence });
  const changed = await store(source, "a", change);
  await publish();
  const [seriesId, id] = [await eventIdOf(series), await eventIdOf(changed)];
  expect(await database.events.get(seriesId!)).toMatchObject({ recurrence, seriesId: null });
  expect(await database.events.get(id!)).toMatchObject({ ...change, seriesId, recurrence: null });

  const days = async (eventId: string | null) =>
    (await database.eventOccurrences.listByEvent(eventId!)).map(({ startsOn }) => startsOn);
  expect(await days(seriesId)).toEqual(["2027-04-01", "2027-04-15"]);
  expect(await days(id)).toEqual(["2027-04-01"]);

  expect(await publish()).toMatchObject({ added: [], changed: [], withdrawn: [] });
  await database.sourceEvents.markRemoved([changed.id], now);
  expect(await publish()).toMatchObject({ added: [], changed: [], withdrawn: [id] });
  expect(await days(seriesId)).toEqual(["2027-04-01", "2027-04-08", "2027-04-15"]);
  expect(await days(id)).toEqual([]);
  await store(source, "a", change);
  expect(await publish()).toMatchObject({ added: [id], changed: [] });
});

test("reports rules that fail, and uses the others", async () => {
  await activate({
    version: 1,
    organiser: [
      { name: "Broken", when: { expression: 'categories[0] == "x"' }, unit: "example-org" },
    ],
  });
  const source = await createSource("one");
  await store(source, "a");
  await store(source, "b");

  expect(await publish()).toMatchObject({
    failures: [{ section: "organiser", rule: "Broken", code: "expression-failed", events: 2 }],
  });
  expect(await shown()).toHaveLength(2);
});

test("runs at the same time give the same as one run", async () => {
  const source = await createSource("one");
  for (const uid of ["a", "b", "c"]) await store(source, uid);

  const summaries = await Promise.all([publish(), publish()]);
  expect(summaries.map(({ added }) => added.length).toSorted()).toEqual([0, 3]);
  expect(await database.events.listAll()).toHaveLength(3);
});

test("keeps exact coordinates until an editor corrects the place", async () => {
  const position = { latitude: 50.5, longitude: 11.25, accuracy: "EXACT" } as const;
  const a = await store(await createSource("one"), "a", { location: "Meadow", position });
  await publish();
  const eventId = (await eventIdOf(a))!;
  expect(await database.events.get(eventId)).toMatchObject({ latitude: 50.5, longitude: 11.25 });

  await database.eventCorrections.set({
    eventId,
    field: "location",
    value: "Barn",
    sourceValue: "Meadow",
    editedById: null,
  });
  await publish();
  expect(await database.events.get(eventId)).toMatchObject({
    location: "Barn",
    latitude: null,
    longitude: null,
  });
});

test("keeps places and organisers with a UID, and uses what admins linked", async () => {
  const source = await createSource("one");
  const details = {
    location: "Hall",
    locationDetails: { uid: "p1", shortName: "H", address: "Market 1" },
    organizer: { name: "Choir", address: null },
    organizerDetails: {
      uid: "o1",
      shortName: null,
      email: "choir@example.org",
      phone: "123",
      url: null,
    },
  };
  const a = await store(source, "a", details);
  await publish();
  const [place] = await database.feedPlaces.list();
  const [organizer] = await database.feedOrganizers.list();
  expect(place).toMatchObject({ uid: "p1", name: "Hall", address: "Market 1", placeId: null });
  expect(organizer).toMatchObject({ uid: "o1", name: "Choir", phone: "123", unitLink: "created" });
  await publish();
  expect(await database.feedPlaces.list()).toEqual([place]);

  const country = await database.places.create({
    ...{ kind: "country", name: "Linked", parentId: null, aliases: [] },
    ...NO_ADDRESS,
  });
  await database.feedPlaces.link(place!.id, { placeId: country.id, placeLink: "decided" });
  await database.feedOrganizers.link(organizer!.id, { unitId, unitLink: "decided" });
  await store(source, "a", {
    ...details,
    organizerDetails: { ...details.organizerDetails, phone: "456" },
  });
  await publish();
  const eventId = (await eventIdOf(a))!;
  expect(await database.events.get(eventId)).toMatchObject({ placeId: country.id, unitId });
  // The new number arrives, and the link stays.
  expect(await database.feedOrganizers.get(organizer!.id)).toMatchObject({ phone: "456", unitId });

  await database.sources.delete(source.id);
  await database.places.delete(country.id);
  await publish();
  expect(await database.feedPlaces.list()).toMatchObject([{ uid: "p1", placeId: null }]);
  expect(await database.feedOrganizers.list()).toMatchObject([{ uid: "o1", unitId }]);
});
