import { randomUUID } from "node:crypto";

import {
  NO_FURTHER_FIELDS,
  type Access,
  AccessDeniedError,
  type CorrectionValues,
  createAccess,
  type SourceEvent,
} from "@calmeleon/core";
import { type Database, openDatabase } from "@calmeleon/db";
import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";
import { publishEvents } from "@calmeleon/pipeline";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import { listChanges } from "../../src/server/changes.ts";
import { NotFoundError } from "../../src/server/errors.ts";
import {
  confirmCorrection,
  correctEvent,
  getEventDetails,
  listEvents,
  undoCorrection,
} from "../../src/server/events.ts";
import { getSource } from "../../src/server/sources.ts";

const now = new Date("2027-02-01T12:00:00Z");

let server: TestDatabase;
let db: Database;
let admin: Access;
let editor: Access;
let units: { city: string; music: string };
let sourceId: string;
let eventId: string;

beforeAll(async () => {
  server = await startTestDatabase();
  db = openDatabase({ url: server.url });
  const unit = async (slug: string) =>
    (await db.orgUnits.create({ slug, name: slug, parentId: null })).id;
  units = { city: await unit("city"), music: await unit("music") };
  const adminId = await server.addUser({ name: "Ada", role: "admin" });
  admin = createAccess({ userId: adminId, isAdmin: true, unitIds: [] });
  editor = await editorOf(units.music);
});
afterAll(async () => {
  await db?.close();
  await server?.stop();
});
beforeEach(async () => {
  for (const { id } of await db.sources.list()) await db.sources.delete(id);
  sourceId = (
    await db.sources.create({
      slug: "school",
      name: "School calendar",
      url: "https://example.org/feed.ics",
      ownerUnitId: units.music,
      defaultUnitId: units.music,
    })
  ).id;
  eventId = await deliver();
});

const editorOf = async (...unitIds: string[]) =>
  createAccess({ userId: await server.addUser({ name: "Eve" }), isAdmin: false, unitIds });

/** Stores an event as its source delivers it, publishes it and returns the ID it then has. */
async function deliver(changes: Partial<SourceEvent> = {}): Promise<string> {
  const { id } = await db.sourceEvents.upsert({
    sourceId,
    contentHash: "1",
    event: {
      uid: "a",
      recurrenceId: null,
      title: "Concert",
      description: null,
      location: "Town hall",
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
      ...changes,
    },
  });
  await publishEvents(db, now);
  return (await db.sourceEvents.get(id))!.eventId!;
}

const correct = (access: Access, values: CorrectionValues, id = eventId) =>
  correctEvent(db, access, { eventId: id, values }, now);
const undo = (access: Access, field: "title" | "unitId" | "location", id = eventId) =>
  undoCorrection(db, access, { eventId: id, field }, now);
const details = async (id = eventId) => (await getEventDetails(db, admin, id))!;
const actions = async () =>
  (await db.auditLog.listByTarget("Event", eventId)).map(({ action, details }) => [
    action,
    details,
  ]);

test("an editor corrects an event, and the audit log says so", async () => {
  await correct(editor, { title: "Spring concert", location: "Town hall" });

  const { values, corrected, sources } = await details();
  expect(values).toMatchObject({ title: "Spring concert", location: "Town hall" });
  expect(corrected).toMatchObject([
    {
      field: "title",
      source: "Concert",
      own: { value: "Spring concert", isSourceChanged: false, idle: null, editor: "Eve" },
    },
  ]);
  expect(sources).toEqual(["School calendar"]);
  expect(await actions()).toEqual([["event.corrected", { title: '"Spring concert"' }]]);
  expect(await listChanges(db, admin)).toMatchObject([{ actor: "Eve", target: "Spring concert" }]);

  // Sending the same again is no change.
  await correct(admin, { title: "Spring concert" });
  expect((await details()).corrected).toMatchObject([{ own: { editor: "Eve" } }]);
  expect(await actions()).toHaveLength(1);
});

test("an event of a source without a unit waits for an admin, who can give it one", async () => {
  await db.sources.update(sourceId, { ownerUnitId: null, defaultUnitId: null });
  await publishEvents(db, now);
  const query = { text: "", selection: "without-unit", page: 1 } as const;
  const idsFor = async (access: Access) =>
    (await listEvents(db, access, query, now, 50)).items.map(({ event }) => event.id);

  expect(await idsFor(admin)).toEqual([eventId]);
  expect(await idsFor(editor)).toEqual([]);
  expect(await getEventDetails(db, editor, eventId)).toBeNull();
  await expect(correct(editor, { unitId: units.music })).rejects.toThrow(AccessDeniedError);

  await correct(admin, { unitId: units.music });
  expect(await idsFor(admin)).toEqual([]);
  expect((await getEventDetails(db, editor, eventId))?.event.unitId).toBe(units.music);
  // The right on the event gives none on its source.
  expect(await getSource(db, editor, sourceId)).toBeNull();
});

test("a changed source is reported until the editor keeps or undoes the correction", async () => {
  await correct(editor, { title: "Spring concert" });
  await deliver({ title: "Concert tonight" });
  expect((await details()).corrected).toMatchObject([
    {
      source: "Concert tonight",
      own: { value: "Spring concert", previousSource: "Concert", isSourceChanged: true },
    },
  ]);
  const changed = () =>
    listEvents(db, editor, { text: "", selection: "source-changed", page: 1 }, now, 10);
  expect((await changed()).count).toBe(1);

  await confirmCorrection(db, editor, { eventId, field: "title" }, now);
  expect((await details()).corrected).toMatchObject([
    { own: { value: "Spring concert", isSourceChanged: false } },
  ]);
  expect((await changed()).count).toBe(0);

  await undo(editor, "title");
  expect(await details()).toMatchObject({ values: { title: "Concert tonight" }, corrected: [] });
  expect((await actions()).map(([action]) => action)).toEqual([
    "event.corrected",
    "event.correction-confirmed",
    "event.correction-undone",
  ]);
});

test("entering the value of the source takes the correction back", async () => {
  await correct(editor, { title: "Spring concert" });
  await correct(editor, { title: "Concert" });
  expect(await db.eventCorrections.listByEvent(eventId)).toEqual([]);
});

test("a source that adopts the value leaves the correction without effect", async () => {
  await correct(editor, { title: "Spring concert" });
  await deliver({ title: "Spring concert" });
  expect((await details()).corrected).toMatchObject([
    { own: { idle: "same", isSourceChanged: false } },
  ]);
  await deliver({ title: "Spring concert", visibility: "private" });
  await db.eventCorrections.set({
    eventId,
    field: "visibility",
    value: "public",
    sourceValue: "public",
    editedById: null,
  });
  await publishEvents(db, now);
  const { corrected, values } = await details();
  expect(values.visibility).toBe("private");
  expect(corrected).toMatchObject([
    { field: "title" },
    { field: "visibility", own: { idle: "unusable", editor: null } },
  ]);
});

test("without the right on the unit, an event can neither be seen nor changed", async () => {
  const stranger = await editorOf(units.city);
  expect(await getEventDetails(db, stranger, eventId)).toBeNull();
  const query = { text: "", selection: "all", page: 1 } as const;
  expect(await listEvents(db, stranger, query, now, 10)).toEqual({ items: [], count: 0 });
  expect((await listEvents(db, editor, query, now, 10)).count).toBe(1);

  await correct(admin, { title: "Spring concert" });
  for (const attempt of [
    () => correct(stranger, { title: "Mine" }),
    () => undo(stranger, "title"),
    () => confirmCorrection(db, stranger, { eventId, field: "title" }, now),
  ]) {
    await expect(attempt()).rejects.toThrow(AccessDeniedError);
  }
  expect((await details()).values.title).toBe("Spring concert");
  expect(await actions()).toHaveLength(1);
});

test("moving an event needs the rights on both units, and so does moving it back", async () => {
  for (const unitId of [units.city, null]) {
    await expect(correct(editor, { unitId })).rejects.toThrow(AccessDeniedError);
  }
  const both = await editorOf(units.city, units.music);
  expect((await getEventDetails(db, both, eventId))!.moveTo.toSorted()).toEqual(
    [units.city, units.music].toSorted(),
  );
  await correct(both, { unitId: units.city });
  expect((await details()).values.unitId).toBe(units.city);

  // The rights follow at once.
  await expect(correct(editor, { title: "Mine" })).rejects.toThrow(AccessDeniedError);
  const cityOnly = await editorOf(units.city);
  await correct(cityOnly, { title: "City concert" });
  await expect(undo(cityOnly, "unitId")).rejects.toThrow(AccessDeniedError);
  expect((await details()).values.unitId).toBe(units.city);

  await undo(both, "unitId");
  expect((await details()).values.unitId).toBe(units.music);
});

test("a changed occurrence can differ from the correction of its series", async () => {
  const recurrence = { rules: ["FREQ=WEEKLY;COUNT=3"], additional: [], excluded: [] };
  const seriesId = await deliver({ recurrence });
  const time = { allDay: true, startsOn: "2027-04-09", endsOn: "2027-04-10" } as const;
  const movedId = await deliver({ recurrenceId: "2027-04-08", time });

  await correct(editor, { title: "Spring concert" }, seriesId);
  const { occurrences } = await details(seriesId);
  expect(occurrences.map(({ id, title }) => [id, title])).toEqual([[movedId, "Spring concert"]]);
  expect(await details(movedId)).toMatchObject({
    series: { id: seriesId },
    corrected: [{ field: "title", source: "Concert", own: null }],
  });

  await correct(editor, { title: "Concert" }, movedId);
  expect((await details(movedId)).values.title).toBe("Concert");
  await undo(editor, "title", movedId);
  expect((await details(movedId)).values.title).toBe("Spring concert");
});

test("what does not exist or is withdrawn cannot be corrected", async () => {
  await expect(correct(admin, { unitId: randomUUID() })).rejects.toThrow(NotFoundError);
  await expect(undo(admin, "title")).rejects.toThrow(NotFoundError);
  await expect(confirmCorrection(db, admin, { eventId, field: "title" }, now)).rejects.toThrow(
    NotFoundError,
  );
  expect(await getEventDetails(db, admin, randomUUID())).toBeNull();

  const present = await db.sourceEvents.listPresent();
  await db.sourceEvents.markRemoved(
    present.map(({ id }) => id),
    now,
  );
  await publishEvents(db, now);
  expect(await getEventDetails(db, admin, eventId)).toBeNull();
  await expect(correct(admin, { title: "Gone" })).rejects.toThrow(NotFoundError);
});
