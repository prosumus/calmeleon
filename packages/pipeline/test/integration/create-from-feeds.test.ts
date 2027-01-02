import { NO_FURTHER_FIELDS, type SourceEvent } from "@calmeleon/core";
import { openDatabase, type Database, type Source } from "@calmeleon/db";
import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import { publishEvents } from "../../src/index.ts";

let server: TestDatabase;
let database: Database;
let source: Source;

const now = new Date("2027-03-01T12:00:00Z");
const publish = () => publishEvents(database, now);

beforeAll(async () => {
  server = await startTestDatabase();
  database = openDatabase({ url: server.url });
});
afterAll(async () => {
  await database?.close();
  await server?.stop();
});
let number = 0;
beforeEach(async () => {
  for (const { id } of await database.sources.list()) await database.sources.delete(id);
  source = await database.sources.create({
    slug: `feed-${++number}`,
    name: "Feed",
    url: "https://example.org/feed.ics",
    ownerUnitId: null,
  });
});

const store = (uid: string, changes: Partial<SourceEvent>) =>
  database.sourceEvents.upsert({
    sourceId: source.id,
    contentHash: JSON.stringify(changes),
    event: {
      ...{ uid, recurrenceId: null, title: uid, description: null, location: null },
      ...{ organizer: null, contact: null, categories: [], url: null, recurrence: null },
      ...{ status: "confirmed", visibility: "public", raw: "" },
      time: { allDay: true, startsOn: "2027-04-01", endsOn: "2027-04-02" },
      ...NO_FURTHER_FIELDS,
      ...changes,
    },
  });
const at = (uid: string, location: string, address: string | null): Partial<SourceEvent> => ({
  location,
  locationDetails: { uid, shortName: null, address },
});
const by = (
  uid: string,
  name: string,
  details: Partial<SourceEvent["organizerDetails"]> = {},
): Partial<SourceEvent> => ({
  organizer: { name, address: null },
  organizerDetails: { ...NO_FURTHER_FIELDS.organizerDetails, uid, ...details },
});
const eventOf = async (title: string) =>
  (await database.events.listAll()).find((each) => each.title === title && !each.withdrawnAt)!;
const pathOf = async (id: string | null) => {
  const places = await database.places.list();
  const path: string[] = [];
  for (let place = places.find((each) => each.id === id); place;) {
    path.unshift(place.name);
    const { parentId } = place;
    place = places.find((each) => each.id === parentId);
  }
  return path;
};

test("a place from a feed becomes one with country and town, and stays as people leave it", async () => {
  await store("a", at("p1", "Library", "Weg 4, 12345 Oldtown, Deutschland"));
  await store("b", at("p1", "Library", "Weg 4, 12345 Oldtown, Deutschland"));
  await store("c", at("p2", "Museum", "Ring 1, 12345 Oldtown"));
  await publish();

  const { placeId } = await eventOf("a");
  expect(await pathOf(placeId)).toEqual(["Deutschland", "Oldtown", "Library"]);
  expect((await eventOf("b")).placeId).toBe(placeId);
  // The town is known by then, so the second place needs no country.
  expect(await pathOf((await eventOf("c")).placeId)).toEqual(["Deutschland", "Oldtown", "Museum"]);
  expect(await database.places.get(placeId!)).toMatchObject({ address: "Weg 4", phone: null });
  expect((await database.auditLog.listByTarget("Place", placeId!))[0]).toMatchObject({
    action: "place.created",
    actorId: null,
    details: { uid: "p1" },
  });

  const count = (await database.places.list()).length;
  await database.places.update(placeId!, { name: "City library", address: "Weg 5" });
  await store("a", at("p1", "Library (new)", "Weg 6, 12345 Oldtown, Deutschland"));
  await publish();
  expect(await database.places.get(placeId!)).toMatchObject({
    name: "City library",
    address: "Weg 5",
  });
  expect((await eventOf("a")).placeId).toBe(placeId);

  // Whoever deletes a place does not want it back.
  await database.places.delete(placeId!);
  await publish();
  expect(await database.places.list()).toHaveLength(count - 1);
});

test("an organiser becomes an organisation at the top with its contact data", async () => {
  const details = { email: "ms@example.org", phone: "123", url: "https://ms.example.org/" };
  await store("lesson", {
    ...by("o1", "Musikschule Süd", details),
    position: { latitude: 50.5, longitude: 11.25, accuracy: "ORGANIZER" },
    properties: { "X-ORGANIZER-ADDRESS": ["Platz 2\n12345 Oldtown"] },
    coOrganizers: [
      { ...NO_FURTHER_FIELDS.organizerDetails, name: "Choir", uid: "o2", url: "javascript:x" },
    ],
  });
  await publish();

  const units = await database.orgUnits.list();
  const unit = units.find(({ name }) => name === "Musikschule Süd")!;
  expect(unit).toMatchObject({
    ...{ slug: "musikschule-sued", parentId: null, address: "Platz 2, 12345 Oldtown" },
    ...{ latitude: 50.5, longitude: 11.25 },
    ...{ email: "ms@example.org", phone: "123", website: "https://ms.example.org/" },
  });
  expect(units.find(({ name }) => name === "Choir")).toMatchObject({ website: null });
  expect((await eventOf("lesson")).unitId).toBe(unit.id);
  expect(await database.unitMemberships.list()).toEqual([]);

  // Its place is made as well, but does not become that of its events.
  const record = (await database.feedOrganizers.list()).find(({ uid }) => uid === "o1")!;
  expect(record).toMatchObject({ unitLink: "created", placeLink: "created" });
  expect(await database.places.get(record.placeId!)).toMatchObject({
    ...{ name: "Musikschule Süd", address: "Platz 2", phone: "123" },
  });
  expect((await eventOf("lesson")).placeId).toBeNull();

  // New contact data arrives, except where a person has changed it.
  await database.orgUnits.update(unit.id, { email: "office@example.org", name: "School" });
  await store(
    "lesson",
    by("o1", "Musikschule Süd", { ...details, email: "new@x.org", phone: "9" }),
  );
  await publish();
  expect(await database.orgUnits.get(unit.id)).toMatchObject({
    ...{ name: "School", email: "office@example.org", phone: "9" },
  });
  expect(await database.places.get(record.placeId!)).toMatchObject({ email: "new@x.org" });
});

test("an organisation with the name is linked, and equal short names are told apart", async () => {
  const known = await database.orgUnits.create({ slug: "sport", name: "Sport", parentId: null });
  await store("run", by("o3", "SPORT"));
  await store("walk", by("o4", "Sport!club"));
  await store("swim", by("o5", "Sport club e"));
  await database.orgUnits.create({ slug: "sport-club", name: "Other", parentId: null });
  await publish();
  expect((await eventOf("run")).unitId).toBe(known.id);
  const slugs = (await database.orgUnits.list()).map(({ slug }) => slug);
  expect(slugs).toEqual(expect.arrayContaining(["sport-club-2", "sport-club-e"]));
});

test("private events create nothing", async () => {
  const before = [await database.places.list(), await database.orgUnits.list()];
  await store("secret", {
    ...at("p9", "Home", "Weg 9, 12345 Oldtown, Deutschland"),
    ...by("o9", "Somebody"),
    visibility: "private",
  });
  await publish();
  expect([await database.places.list(), await database.orgUnits.list()]).toEqual(before);
  expect(await database.addressQueries.listOpen(100)).toEqual([]);
});

test("what is not clear waits for the address lookup, which is asked once", async () => {
  const address = "Weg 4, 54321 Newtown";
  await store("party", at("p5", "Barn", address));
  await publish();
  await publish();
  expect((await eventOf("party")).placeId).toBeNull();
  expect(await database.addressQueries.listOpen(100)).toEqual([address]);

  await database.addressQueries.answer(
    address,
    {
      ...{ country: "AT", city: "Newtown", street: "Weg 4", googlePlaceId: "g" },
      ...{ position: { latitude: 48, longitude: 16 }, mapUrl: "https://maps.example.org/g" },
    },
    now,
  );
  expect(await database.addressQueries.listOpen(100)).toEqual([]);
  expect(await database.addressQueries.countAnsweredSince(now)).toBe(1);
  await publish();
  const { placeId } = await eventOf("party");
  expect(await pathOf(placeId)).toEqual(["Österreich", "Newtown", "Barn"]);
  expect(await database.places.get(placeId!)).toMatchObject({
    ...{ latitude: 48, longitude: 16, coordinatesFromGoogle: true, googlePlaceId: "g" },
  });
});
