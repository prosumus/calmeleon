import { randomUUID } from "node:crypto";

import { NO_FURTHER_FIELDS, AccessDeniedError, type Access, createAccess } from "@calmeleon/core";
import { type Database, type JobQueue, openDatabase } from "@calmeleon/db";
import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";
import { publishEvents } from "@calmeleon/pipeline";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";

import { lookUpAddress } from "../../src/server/address-lookup.ts";
import { listChanges } from "../../src/server/changes.ts";
import {
  NotFoundError,
  PlaceInUseError,
  PlaceMisfitError,
  PlaceNameTakenError,
} from "../../src/server/errors.ts";
import { decidePlaceText, listPlaceTexts, undoPlaceText } from "../../src/server/place-texts.ts";
import {
  createPlaces,
  deletePlace,
  getPlaceDetails,
  listPlaceChoices,
  listPlaces,
  updatePlace,
} from "../../src/server/places.ts";

let server: TestDatabase;
let db: Database;
let admin: Access;

const queue = {
  requestSync: vi.fn<JobQueue["requestSync"]>(),
  requestPublish: vi.fn<JobQueue["requestPublish"]>(),
  requestSuggestions: vi.fn<JobQueue["requestSuggestions"]>(),
  testFeed: vi.fn<JobQueue["testFeed"]>(),
  lookUpAddress: vi.fn<JobQueue["lookUpAddress"]>(),
  close: vi.fn<JobQueue["close"]>(),
} satisfies JobQueue;

beforeAll(async () => {
  server = await startTestDatabase();
  db = openDatabase({ url: server.url });
  const userId = await server.addUser({ name: "Ada", role: "admin" });
  admin = createAccess({ userId, isAdmin: true, unitIds: [] });
});
afterAll(async () => {
  await db?.close();
  await server?.stop();
});
beforeEach(() => void vi.clearAllMocks());

const now = new Date("2027-03-01T12:00:00Z");

const add = async (
  kind: "country" | "city" | "area" | "building" | "floor" | "room",
  parentId: string | null,
  name = `test-${randomUUID()}`,
) => (await createPlaces(db, admin, queue, [{ kind, parentId, name }]))[0]!;

async function createTown() {
  const country = await add("country", null);
  const city = await add("city", country.id);
  const building = await add("building", city.id);
  return { country, city, building };
}

const actionsOn = async (id: string) =>
  (await db.auditLog.listByTarget("Place", id)).map(({ action }) => action);

test("only admins change the places", async () => {
  const { city, building } = await createTown();
  const unit = await db.orgUnits.create({ slug: "unit", name: "Unit", parentId: null });
  const editor = createAccess({ userId: randomUUID(), isAdmin: false, unitIds: [unit.id] });
  for (const attempt of [
    () => listPlaceTexts(db, editor, now, 10),
    () => decidePlaceText(db, editor, { text: "Hall", placeId: city.id }, now),
    () => undoPlaceText(db, editor, city.id, now),
    () => createPlaces(db, editor, queue, [{ kind: "building", parentId: city.id, name: "X" }]),
    () => updatePlace(db, editor, queue, building.id, { name: "X" }),
    () => deletePlace(db, editor, queue, building.id),
  ]) {
    await expect(attempt()).rejects.toThrow(AccessDeniedError);
  }
  expect(await db.places.get(building.id)).toEqual(building);
});

test("several places are added at once, or none of them", async () => {
  const { building } = await createTown();
  const rooms = (...names: string[]) =>
    names.map((name) => ({ kind: "room" as const, parentId: building.id, name }));
  await createPlaces(db, admin, queue, rooms("Room 1", "Room 2"));
  await expect(createPlaces(db, admin, queue, rooms("Room 3", "Room 1"))).rejects.toThrow(
    PlaceNameTakenError,
  );
  const names = (await listPlaces(db, admin)).flatMap(({ parentId, name }) =>
    parentId === building.id ? [name] : [],
  );
  expect(names).toEqual(["Room 1", "Room 2"]);
});

test("a place shows what it can become, where it can go and what happened", async () => {
  const { country, city, building } = await createTown();
  const other = await add("city", country.id);
  const campus = await add("area", other.id);
  await add("room", building.id);

  const details = await getPlaceDetails(db, admin, building.id);
  expect(details).toMatchObject({
    place: building,
    // An area can hold the room as well.
    kinds: ["area", "building"],
    kindsBelow: ["area", "floor", "room"],
  });
  expect(details?.moveTo).toEqual(expect.arrayContaining([other.id, campus.id]));
  expect(details?.moveTo).not.toContain(city.id);
  expect(details?.moveTo).not.toContain(country.id);
  expect(details?.changes.map(({ entry }) => entry.action)).toEqual(["place.created"]);
  expect(await getPlaceDetails(db, admin, randomUUID())).toBeNull();
});

test("changes are saved, logged and lead to a new run", async () => {
  const { city, building } = await createTown();
  vi.clearAllMocks();
  const settings = {
    name: "Town hall",
    aliases: ["Old hall"],
    address: "Markt 1",
    latitude: 50.5,
    longitude: 11,
    mapUrl: "https://maps.example.org/1",
  };
  await updatePlace(db, admin, queue, building.id, settings);
  expect(await db.places.get(building.id)).toMatchObject({ ...settings, parentId: city.id });
  expect(queue.requestPublish).toHaveBeenCalledOnce();
  await updatePlace(db, admin, queue, building.id, settings);
  expect(await actionsOn(building.id)).toEqual(["place.created", "place.updated"]);
  const latest = (await listChanges(db, admin)).find(({ entry }) => entry.targetId === building.id);
  expect(latest?.target).toMatch(/ › Town hall$/);
});

test("an address is looked up with its town, by those who may change it", async () => {
  const { country, city, building } = await createTown();
  const unit = await db.orgUnits.create({ slug: randomUUID(), name: "City", parentId: null });
  const answer = { ok: true as const, found: [] };
  queue.lookUpAddress.mockResolvedValue(answer);
  const around = `${city.name}, ${country.name}`;
  const queryOf = async (access: Access, owner: Parameters<typeof lookUpAddress>[3]) => {
    expect(await lookUpAddress(db, access, queue, owner)).toBe(answer);
    return queue.lookUpAddress.mock.lastCall?.[0].query;
  };
  const place = { placeId: building.id };
  expect(await queryOf(admin, { ...place, address: "Markt 1" })).toBe(`Markt 1, ${around}`);
  expect(await queryOf(admin, { ...place, address: null })).toBe(`${building.name}, ${around}`);

  const owner = createAccess({ userId: admin.userId, isAdmin: false, unitIds: [unit.id] });
  const stranger = createAccess({ userId: admin.userId, isAdmin: false, unitIds: [] });
  const address = "Markt 1, Oldtown";
  expect(await queryOf(owner, { unitId: unit.id, address })).toBe(address);
  expect(await queryOf(owner, { unitId: unit.id, address: null })).toBe("City");

  queue.lookUpAddress.mockClear();
  for (const wanted of [
    { ...place, address },
    { unitId: unit.id, address },
  ]) {
    await expect(lookUpAddress(db, stranger, queue, wanted)).rejects.toThrow(AccessDeniedError);
  }
  await expect(lookUpAddress(db, admin, queue, { placeId: randomUUID(), address })).rejects.toThrow(
    NotFoundError,
  );
  expect(queue.lookUpAddress).not.toHaveBeenCalled();
});

test("it is stored whether coordinates are from Google", async () => {
  const { building } = await createTown();
  const origin = async () => {
    const { coordinatesFromGoogle, googlePlaceId } = (await db.places.get(building.id))!;
    return { coordinatesFromGoogle, googlePlaceId };
  };
  const found = { coordinatesFromGoogle: true, googlePlaceId: "ChIJ-1" };
  const position = { latitude: 50.5, longitude: 11 };
  await updatePlace(db, admin, queue, building.id, { ...position, ...found });
  expect(await origin()).toEqual(found);
  await updatePlace(db, admin, queue, building.id, { name: "Hall" });
  expect(await origin()).toEqual(found);
  await updatePlace(db, admin, queue, building.id, { ...position, longitude: 12 });
  expect(await origin()).toEqual({ coordinatesFromGoogle: false, googlePlaceId: null });
});

test("a place cannot be where its kind does not fit", async () => {
  const { country, city, building } = await createTown();
  const [outer, room] = [await add("area", city.id), await add("room", building.id)];
  const inner = await add("area", outer.id);
  for (const [id, changes] of [
    [building.id, { parentId: country.id }],
    [building.id, { parentId: room.id }],
    [building.id, { kind: "room" }],
    [room.id, { address: "Markt 1" }],
    // Two areas could otherwise be inside of each other.
    [outer.id, { parentId: inner.id }],
    [outer.id, { parentId: outer.id }],
  ] as const) {
    await expect(updatePlace(db, admin, queue, id, changes)).rejects.toThrow(PlaceMisfitError);
  }
  await expect(add("room", country.id)).rejects.toThrow(PlaceMisfitError);
  await expect(add("city", randomUUID())).rejects.toThrow(NotFoundError);
  await expect(updatePlace(db, admin, queue, randomUUID(), { name: "X" })).rejects.toThrow(
    NotFoundError,
  );
});

test("only an empty place is deleted", async () => {
  const { city, building } = await createTown();
  await expect(deletePlace(db, admin, queue, city.id)).rejects.toThrow(PlaceInUseError);
  await deletePlace(db, admin, queue, building.id);
  await deletePlace(db, admin, queue, city.id);
  expect(await db.places.get(city.id)).toBeNull();
  expect(await actionsOn(city.id)).toEqual(["place.created", "place.deleted"]);
  const latest = (await listChanges(db, admin)).find(({ entry }) => entry.targetId === city.id);
  expect(latest?.target).toBe(city.name);
});

test("one decision about a text counts for all events with it, until it is undone", async () => {
  const { city, building } = await createTown();
  const room = await add("room", building.id, "Blue room");
  const unit = await db.orgUnits.create({ slug: "texts", name: "Unit", parentId: null });
  const source = await db.sources.create({
    slug: "texts",
    name: "Texts",
    url: "https://example.org/feed.ics",
    ownerUnitId: unit.id,
    defaultUnitId: unit.id,
    publishPermission: "Yes",
    defaultPlaceId: building.id,
  });
  const store = async (uid: string, location: string | null, shortName: string | null = null) =>
    db.sourceEvents.upsert({
      sourceId: source.id,
      contentHash: "1",
      event: {
        uid,
        recurrenceId: null,
        title: uid,
        description: null,
        location,
        organizer: null,
        contact: null,
        categories: [],
        url: null,
        status: "confirmed",
        visibility: "public",
        time: { allDay: true, startsOn: "2027-04-01", endsOn: "2027-04-02" },
        recurrence: null,
        ...NO_FURTHER_FIELDS,
        locationDetails: { uid: null, shortName, address: null },
        raw: "",
      },
    });
  await store("certain", `${building.name}, Blue Room, ${city.name}`);
  await store("town", `Unknown, ${city.name}`);
  await store("vague", "Blue room, left");
  await store("same", "BLUE ROOM left");
  await store("silent", null);
  // What the text leaves open is in another field, so nobody has to decide.
  await store("hinted", city.name, building.name);

  await publishEvents(db, now);
  const placesOfEvents = async () => {
    const events = (await db.events.listAll()).filter(({ unitId }) => unitId === unit.id);
    return Object.fromEntries(events.map(({ title, placeId }) => [title, placeId]));
  };
  const openTexts = async () => listPlaceTexts(db, admin, now, 10);

  const before = {
    certain: room.id,
    town: city.id,
    vague: null,
    same: null,
    silent: building.id,
    hinted: building.id,
  };
  expect(await placesOfEvents()).toEqual(before);
  const { open, openCount } = await openTexts();
  expect(openCount).toBe(2);
  // Either of the two spellings is shown.
  expect(open[0]?.text).toMatch(/^blue room/i);
  expect(open).toMatchObject([
    { events: 2, placeId: null, suggestion: room.id },
    { text: `Unknown, ${city.name}`, events: 1, placeId: city.id, suggestion: null },
  ]);
  expect((await listPlaceTexts(db, admin, now, 1)).open).toHaveLength(1);

  await decidePlaceText(db, admin, { text: "Blue room, left", placeId: room.id }, now);
  await decidePlaceText(db, admin, { text: `Unknown, ${city.name}`, placeId: null }, now);
  expect(await placesOfEvents()).toEqual({ ...before, town: null, vague: room.id, same: room.id });
  const decided = await openTexts();
  expect(decided).toMatchObject({ open: [], openCount: 0 });
  expect(decided.decisions).toHaveLength(2);

  const decision = decided.decisions.find(({ placeId }) => placeId === room.id)!;
  await undoPlaceText(db, admin, decision.id, now);
  await expect(undoPlaceText(db, admin, decision.id, now)).rejects.toThrow(NotFoundError);
  expect(await placesOfEvents()).toEqual({ ...before, town: null });
  const actions = (await db.auditLog.listByTarget("PlaceDecision", decision.id)).map(
    ({ action }) => action,
  );
  expect(actions).toEqual(["place-text.decided", "place-text.undone"]);

  await expect(
    decidePlaceText(db, admin, { text: "Hall", placeId: randomUUID() }, now),
  ).rejects.toThrow(NotFoundError);
  // The source stands for this place.
  await deletePlace(db, admin, queue, room.id);
  await expect(deletePlace(db, admin, queue, building.id)).rejects.toThrow(PlaceInUseError);
});

test("editors can choose among all places", async () => {
  const { country, city } = await createTown();
  const editor = createAccess({ userId: randomUUID(), isAdmin: false, unitIds: [] });
  const choices = new Map(await listPlaceChoices(db, editor));
  expect(choices.get(city.id)).toBe(`${country.name} › ${city.name}`);
});
