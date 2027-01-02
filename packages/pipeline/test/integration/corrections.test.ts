import {
  NO_FURTHER_FIELDS,
  type Correction,
  type CorrectionField,
  type SourceEvent,
} from "@calmeleon/core";
import { openDatabase, type Database, type Source } from "@calmeleon/db";
import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import { publishEvents, toValues } from "../../src/index.ts";

let server: TestDatabase;
let database: Database;
let units: { city: string; music: string };

const now = new Date("2027-03-01T12:00:00Z");
const publish = () => publishEvents(database, now);

beforeAll(async () => {
  server = await startTestDatabase();
  database = openDatabase({ url: server.url });
  const unit = async (slug: string) =>
    (await database.orgUnits.create({ slug, name: slug, parentId: null })).id;
  units = { city: await unit("city"), music: await unit("music") };
});
afterAll(async () => {
  await database?.close();
  await server?.stop();
});
beforeEach(async () => {
  for (const { id } of await database.sources.list()) await database.sources.delete(id);
  await publish();
});

const createSource = (slug: string) =>
  database.sources.create({
    slug,
    name: slug,
    url: "https://example.org/feed.ics",
    ownerUnitId: units.city,
    defaultUnitId: units.city,
  });

const store = (source: Source, uid: string, changes: Partial<SourceEvent> = {}) =>
  database.sourceEvents.upsert({
    sourceId: source.id,
    contentHash: "1",
    event: {
      uid,
      recurrenceId: null,
      title: "Concert",
      description: "With a choir",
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
    },
  });

const eventIdOf = async ({ id }: { id: string }) => (await database.sourceEvents.get(id))!.eventId!;
const days = async (eventId: string) =>
  (await database.eventOccurrences.listByEvent(eventId)).map(({ startsOn }) => startsOn);

async function correct(eventId: string, ...corrections: Correction[]) {
  const shown = toValues((await database.events.get(eventId))!);
  for (const correction of corrections) {
    await database.eventCorrections.set({
      ...correction,
      eventId,
      sourceValue: shown[correction.field],
      editedById: null,
    });
  }
  return publish();
}
const undo = async (eventId: string, field: CorrectionField) => {
  expect(await database.eventCorrections.remove(eventId, field)).toBe(true);
  return publish();
};

test("corrections survive further runs and changes at the source, and can be undone", async () => {
  const source = await createSource("one");
  const stored = await store(source, "a");
  await publish();
  const id = await eventIdOf(stored);
  const before = await database.events.get(id);

  const summary = await correct(
    id,
    { field: "title", value: "Spring concert" },
    { field: "description", value: null },
    { field: "unitId", value: units.music },
    {
      field: "time",
      value: {
        allDay: false,
        startsAt: "2027-04-03T16:00:00Z",
        endsAt: "2027-04-03T18:00:00Z",
        timeZone: "Europe/Berlin",
      },
    },
  );
  expect(summary).toMatchObject({ added: [], changed: [id], withdrawn: [] });
  expect(await database.events.get(id)).toMatchObject({
    title: "Spring concert",
    description: null,
    unitId: units.music,
    allDay: false,
    startsAt: new Date("2027-04-03T16:00:00Z"),
    startsOn: null,
    sourceValues: {
      title: "Concert",
      description: "With a choir",
      unitId: units.city,
      time: { allDay: true, startsOn: "2027-04-01", endsOn: "2027-04-02" },
    },
  });
  expect((await database.eventOccurrences.listByEvent(id)).map(({ startsAt }) => startsAt)).toEqual(
    [new Date("2027-04-03T16:00:00Z")],
  );
  expect((await database.sourceEvents.get(stored.id))?.event).toEqual(stored.event);
  expect(await publish()).toMatchObject({ added: [], changed: [], withdrawn: [] });

  await store(source, "a", { title: "Concert tonight", location: "Town hall" });
  expect(await publish()).toMatchObject({ changed: [id] });
  expect(await database.events.get(id)).toMatchObject({
    title: "Spring concert",
    location: "Town hall",
    sourceValues: { title: "Concert tonight" },
  });

  await undo(id, "title");
  expect((await database.events.get(id))?.title).toBe("Concert tonight");
  for (const field of ["description", "unitId", "time"] as const) await undo(id, field);
  expect(await database.events.get(id)).toEqual({
    ...before,
    title: "Concert tonight",
    location: "Town hall",
    updatedAt: expect.any(Date) as Date,
  });
  expect(await days(id)).toEqual(["2027-04-01"]);
});

test("the stored correction keeps an empty value apart from a missing one", async () => {
  const stored = await store(await createSource("one"), "a");
  await publish();
  const id = await eventIdOf(stored);
  await correct(id, { field: "description", value: null });
  expect(await database.eventCorrections.listByEvent(id)).toMatchObject([
    { field: "description", value: null, sourceValue: "With a choir", editedById: null },
  ]);
  expect(await undo(id, "description")).toMatchObject({ changed: [id] });
  expect(await database.eventCorrections.remove(id, "description")).toBe(false);
});

test("a split leaves the correction with the event that keeps its ID", async () => {
  const [one, two] = [await createSource("one"), await createSource("two")];
  const a = await store(one, "a");
  const b = await store(two, "b", { title: "Choir evening" });
  await database.matchDecisions.decide({
    sourceEventIds: [a.id, b.id],
    verdict: "same",
    decidedById: null,
  });
  await publish();
  const id = await eventIdOf(a);
  expect(await eventIdOf(b)).toBe(id);
  await correct(id, { field: "location", value: "Church" });

  await database.matchDecisions.withdraw([a.id, b.id]);
  await publish();
  const other = await eventIdOf(b);
  expect(await eventIdOf(a)).toBe(id);
  expect(other).not.toBe(id);
  expect(await database.events.get(id)).toMatchObject({ title: "Concert", location: "Church" });
  expect(await database.events.get(other)).toMatchObject({ location: null, sourceValues: null });
});

test("an event that returns still has its correction", async () => {
  const source = await createSource("one");
  const stored = await store(source, "a");
  await publish();
  const id = await eventIdOf(stored);
  await correct(id, { field: "title", value: "Spring concert" });

  await database.sourceEvents.markRemoved([stored.id], now);
  expect(await publish()).toMatchObject({ withdrawn: [id] });
  await store(source, "a");
  expect(await publish()).toMatchObject({ added: [id] });
  expect((await database.events.get(id))?.title).toBe("Spring concert");
});

test("corrections of a series also count for its changed occurrences, its time stays", async () => {
  const source = await createSource("one");
  const recurrence = { rules: ["FREQ=WEEKLY;COUNT=3"], additional: [], excluded: [] };
  const series = await store(source, "a", { recurrence });
  const moved = await store(source, "a", {
    recurrenceId: "2027-04-08",
    description: "Outside",
    time: { allDay: true, startsOn: "2027-04-09", endsOn: "2027-04-10" },
  });
  await publish();
  const [seriesId, movedId] = [await eventIdOf(series), await eventIdOf(moved)];

  await correct(
    seriesId,
    { field: "title", value: "Spring concert" },
    { field: "description", value: "With two choirs" },
    {
      field: "time",
      value: {
        allDay: true,
        startsOn: "2027-05-01",
        endsOn: "2027-05-02",
        timeZone: "Europe/Berlin",
      },
    },
  );
  expect(await days(seriesId)).toEqual(["2027-04-01", "2027-04-15"]);
  expect(await database.events.get(movedId)).toMatchObject({
    title: "Spring concert",
    description: "Outside",
    sourceValues: { title: "Concert" },
  });

  await correct(movedId, {
    field: "time",
    value: {
      allDay: true,
      startsOn: "2027-04-10",
      endsOn: "2027-04-11",
      timeZone: "Europe/Berlin",
    },
  });
  expect(await days(movedId)).toEqual(["2027-04-10"]);
  expect(await days(seriesId)).toEqual(["2027-04-01", "2027-04-15"]);
});

test("the source's unit counts again when the corrected one is deleted", async () => {
  const stored = await store(await createSource("one"), "a");
  await publish();
  const id = await eventIdOf(stored);
  const gone = await database.orgUnits.create({ slug: "gone", name: "gone", parentId: null });
  await correct(id, { field: "unitId", value: gone.id });
  expect((await database.events.get(id))?.unitId).toBe(gone.id);

  await database.orgUnits.delete(gone.id);
  await publish();
  expect(await database.events.get(id)).toMatchObject({ unitId: units.city, sourceValues: null });
});

test("a corrected text finds its place, and a corrected place stays", async () => {
  const empty = { aliases: [], address: null, latitude: null, longitude: null, mapUrl: null };
  const land = await database.places.create({
    kind: "country",
    name: "Land",
    parentId: null,
    ...empty,
  });
  const town = (name: string) =>
    database.places.create({ kind: "city", name, parentId: land.id, ...empty });
  const [first, second] = [await town("Oldtown"), await town("Newtown")];
  const stored = await store(await createSource("one"), "a", { location: "Oldtown" });
  await publish();
  const id = await eventIdOf(stored);
  const placeId = async () => (await database.events.get(id))!.placeId;
  expect(await placeId()).toBe(first.id);

  await correct(id, { field: "location", value: "Newtown" });
  expect(await placeId()).toBe(second.id);
  await correct(id, { field: "placeId", value: first.id });
  expect(await placeId()).toBe(first.id);
  await undo(id, "location");
  await undo(id, "placeId");
  expect(await placeId()).toBe(first.id);
  await correct(id, { field: "placeId", value: null });
  expect(await placeId()).toBeNull();
});
