import { randomUUID } from "node:crypto";

import {
  AccessDeniedError,
  type Access,
  createAccess,
  NO_ADDRESS,
  NO_FURTHER_FIELDS,
} from "@calmeleon/core";
import { type Database, openDatabase } from "@calmeleon/db";
import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";
import { publishEvents } from "@calmeleon/pipeline";
import { afterAll, beforeAll, expect, test } from "vitest";

import { listChanges } from "../../src/server/changes.ts";
import { NotFoundError } from "../../src/server/errors.ts";
import {
  getFeedOrganizer,
  getFeedPlace,
  linkFeedOrganizer,
  linkFeedOrganizerPlace,
  linkFeedPlace,
  listFeedOrganizers,
  listFeedPlaces,
} from "../../src/server/feed-records.ts";
import { listPlaceTexts } from "../../src/server/place-texts.ts";
import { testEvent } from "../support/test-event.ts";

let server: TestDatabase;
let db: Database;
let admin: Access;

const now = new Date("2027-03-01T12:00:00Z");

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

test("admins link what feeds name by a UID, and the events follow", async () => {
  const unit = await db.orgUnits.create({ slug: "choir", name: "Choir", parentId: null });
  const place = (kind: "country" | "city" | "building", name: string, parentId: string | null) =>
    db.places.create({ ...NO_ADDRESS, aliases: [], kind, name, parentId });
  const country = await place("country", "Land", null);
  const city = await place("city", "Town", country.id);
  const hall = await place("building", "Hall", city.id);
  const source = await db.sources.create({
    slug: "feed",
    name: "Feed",
    url: "https://example.org/feed.ics",
    ownerUnitId: null,
  });
  await db.sourceEvents.upsert({
    sourceId: source.id,
    contentHash: "1",
    event: testEvent("Concert", "2027-04-01", {
      location: "Big stage",
      locationDetails: { uid: "p1", shortName: "Hall", address: "Market 1" },
      organizer: { name: "Choir?", address: null },
      organizerDetails: { ...NO_FURTHER_FIELDS.organizerDetails, uid: "o1", phone: "123" },
    }),
  });
  await publishEvents(db, now);
  const published = async () => (await db.events.listAll())[0];
  // Without a town and a country no place is made, but the organiser is the only unit of its name.
  expect(await published()).toMatchObject({ placeId: null, unitId: unit.id });
  expect((await listPlaceTexts(db, admin, now, 10)).openCount).toBe(1);

  const [feedPlace] = await listFeedPlaces(db, admin);
  const [organizer] = await listFeedOrganizers(db, admin);
  expect(await getFeedPlace(db, admin, feedPlace!.id)).toMatchObject({
    data: { uid: "p1", address: "Market 1" },
    suggestion: hall.id,
    targetId: null,
  });
  expect(await getFeedOrganizer(db, admin, organizer!.id)).toMatchObject({
    data: { uid: "o1", phone: "123" },
    targetId: unit.id,
    place: { targetId: null, suggestion: null },
  });

  await linkFeedPlace(db, admin, { id: feedPlace!.id, targetId: hall.id }, now);
  await linkFeedOrganizer(db, admin, { id: organizer!.id, targetId: unit.id }, now);
  expect(await published()).toMatchObject({ placeId: hall.id, unitId: unit.id });
  // The UID decides, so nobody has to explain the text.
  expect((await listPlaceTexts(db, admin, now, 10)).openCount).toBe(0);

  await linkFeedPlace(db, admin, { id: feedPlace!.id, targetId: null }, now);
  await linkFeedOrganizer(db, admin, { id: organizer!.id, targetId: null }, now);
  expect(await published()).toMatchObject({ placeId: null, unitId: null });
  const changes = (await listChanges(db, admin)).map(({ entry, target }) => [entry.action, target]);
  expect(changes).toEqual([
    ["feed-organizer.unlinked", "Choir?"],
    ["feed-place.unlinked", "Big stage"],
    ["feed-organizer.linked", "Choir?"],
    ["feed-place.linked", "Big stage"],
  ]);
  expect((await getFeedPlace(db, admin, feedPlace!.id))?.changes).toHaveLength(2);

  await publishEvents(db, now);
  expect(await published()).toMatchObject({ placeId: null, unitId: null });
  await linkFeedOrganizerPlace(db, admin, { id: organizer!.id, targetId: hall.id });
  expect(await published()).toMatchObject({ placeId: null });
  expect((await getFeedOrganizer(db, admin, organizer!.id))?.place?.targetId).toBe(hall.id);
  await linkFeedOrganizerPlace(db, admin, { id: organizer!.id, targetId: null });

  const gone = { id: feedPlace!.id, targetId: randomUUID() };
  await expect(linkFeedPlace(db, admin, gone, now)).rejects.toThrow(NotFoundError);
  await expect(linkFeedOrganizer(db, admin, gone, now)).rejects.toThrow(NotFoundError);
  await expect(linkFeedOrganizerPlace(db, admin, gone)).rejects.toThrow(NotFoundError);
  const unknown = { id: randomUUID(), targetId: null };
  await expect(linkFeedPlace(db, admin, unknown, now)).rejects.toThrow(NotFoundError);
  await expect(linkFeedOrganizer(db, admin, unknown, now)).rejects.toThrow(NotFoundError);
  await expect(linkFeedOrganizerPlace(db, admin, unknown)).rejects.toThrow(NotFoundError);
  expect(await getFeedPlace(db, admin, unknown.id)).toBeNull();
  expect(await getFeedOrganizer(db, admin, unknown.id)).toBeNull();
});

test("editors see and change nothing of it", async () => {
  const unitIds = (await db.orgUnits.list()).map(({ id }) => id);
  const editor = createAccess({ userId: randomUUID(), isAdmin: false, unitIds });
  const link = { id: randomUUID(), targetId: null };
  for (const attempt of [
    listFeedPlaces(db, editor),
    listFeedOrganizers(db, editor),
    getFeedPlace(db, editor, link.id),
    getFeedOrganizer(db, editor, link.id),
    linkFeedPlace(db, editor, link, now),
    linkFeedOrganizer(db, editor, link, now),
    linkFeedOrganizerPlace(db, editor, link),
  ]) {
    await expect(attempt).rejects.toThrow(AccessDeniedError);
  }
});
