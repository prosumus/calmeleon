import { randomUUID } from "node:crypto";

import { type Access, AccessDeniedError, createAccess } from "@calmeleon/core";
import { type Database, openDatabase, ReservedSlugError } from "@calmeleon/db";
import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";
import { publishEvents } from "@calmeleon/pipeline";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  createCalendar,
  deleteCalendar,
  getCalendar,
  listCalendarChanges,
  listEditableCalendars,
  listFilterChoices,
  previewCalendar,
  setCalendarEnabled,
  updateCalendar,
} from "../../src/server/calendars.ts";
import { listChanges } from "../../src/server/changes.ts";
import { NameTakenError, NotFoundError } from "../../src/server/errors.ts";
import { readCalendarFeed } from "../../src/server/public-calendar.ts";
import { addEvent, addSource, evening } from "../support/stored-events.ts";

const now = new Date("2027-02-01T12:00:00Z");

let server: TestDatabase;
let db: Database;
let admin: Access;
/** May edit "music", which is below "city". */
let editor: Access;
let city: string;
let music: string;
let sourceId: string;
let hiddenSourceId: string;

beforeAll(async () => {
  server = await startTestDatabase();
  db = openDatabase({ url: server.url });
  const userId = await server.addUser({ name: "Ada", role: "admin" });
  admin = createAccess({ userId, isAdmin: true, unitIds: [] });
  city = (await db.orgUnits.create({ slug: "city", name: "Stadt", parentId: null })).id;
  music = (await db.orgUnits.create({ slug: "music", name: "Musik", parentId: city })).id;
  editor = createAccess({
    userId: await server.addUser({ name: "Eve" }),
    isAdmin: false,
    unitIds: [music],
  });
  sourceId = await addSource(db, "open", { ownerUnitId: music });
  hiddenSourceId = await addSource(db, "closed", { ownerUnitId: city, publishPermission: null });
  const time = evening("2027-02-10");
  await addEvent(db, sourceId, { uid: "1", title: "Konzert", categories: ["Musik"], time });
  await addEvent(db, sourceId, { uid: "2", title: "Probe", time: evening("2027-02-11") });
  await addEvent(db, sourceId, { uid: "3", title: "Geheim", visibility: "private", time });
  await addEvent(db, sourceId, { uid: "4", title: "Vorbei", time: evening("2027-01-10") });
  await addEvent(db, hiddenSourceId, { uid: "5", title: "Ohne Freigabe", time });
  await publishEvents(db, now);
});
afterAll(async () => {
  await db?.close();
  await server?.stop();
});

const settings = (ownerUnitId: string) => ({
  slug: `c-${randomUUID()}`,
  name: "Kalender",
  ownerUnitId,
  filter: { category: ["Musik"] },
});
const addCalendar = (ownerUnitId: string) => createCalendar(db, admin, settings(ownerUnitId));
const actionsOf = async (id: string) =>
  (await listCalendarChanges(db, (await db.publishedCalendars.get(id))!)).map(
    ({ entry, actor }) => `${entry.action} by ${actor}`,
  );

describe("rights", () => {
  test("editors create, change, switch off and delete calendars of their units", async () => {
    const calendar = await createCalendar(db, editor, settings(music));
    await updateCalendar(db, editor, calendar.id, { name: "Neu", filter: { q: ["Chor"] } });
    await setCalendarEnabled(db, editor, { calendarId: calendar.id, enabled: false });
    expect(await getCalendar(db, editor, calendar.id)).toMatchObject({
      name: "Neu",
      filter: { q: ["Chor"] },
      enabled: false,
    });
    expect(await actionsOf(calendar.id)).toEqual([
      "calendar.disabled by Eve",
      "calendar.updated by Eve",
      "calendar.created by Eve",
    ]);

    await deleteCalendar(db, editor, calendar.id);
    expect(await getCalendar(db, editor, calendar.id)).toBeNull();
    const [latest] = await listChanges(db, admin);
    expect(latest).toMatchObject({ target: "Neu", entry: { action: "calendar.deleted" } });
  });

  test("they neither see nor change the others", async () => {
    const foreign = await addCalendar(city);
    const own = await addCalendar(music);
    const visible = (await listEditableCalendars(db, editor)).map(({ id }) => id);
    expect(visible).toContain(own.id);
    expect(visible).not.toContain(foreign.id);
    expect(await getCalendar(db, editor, foreign.id)).toBeNull();

    const attempts = [
      () => createCalendar(db, editor, settings(city)),
      () => updateCalendar(db, editor, foreign.id, { name: "x" }),
      // Neither take a calendar over nor give one away.
      () => updateCalendar(db, editor, foreign.id, { ownerUnitId: music }),
      () => updateCalendar(db, editor, own.id, { ownerUnitId: city }),
      () => setCalendarEnabled(db, editor, { calendarId: foreign.id, enabled: false }),
      () => deleteCalendar(db, editor, foreign.id),
    ];
    for (const attempt of attempts) await expect(attempt()).rejects.toThrow(AccessDeniedError);
    expect(await db.publishedCalendars.get(foreign.id)).toEqual(foreign);
    expect(await db.publishedCalendars.get(own.id)).toEqual(own);
  });
});

describe("saving", () => {
  test("refuses links that are taken or reserved", async () => {
    const { slug } = await addCalendar(city);
    const create = (changes: object) =>
      createCalendar(db, admin, { ...settings(city), ...changes });
    await expect(create({ slug })).rejects.toThrow(NameTakenError);
    await expect(create({ slug: "events" })).rejects.toThrow(ReservedSlugError);
  });

  test("refuses what does not exist, but keeps what was deleted later", async () => {
    const unknown = randomUUID();
    for (const filter of [{ unit: [unknown] }, { "-source": [unknown] }]) {
      await expect(createCalendar(db, admin, { ...settings(city), filter })).rejects.toThrow(
        NotFoundError,
      );
    }
    for (const attempt of [
      () => updateCalendar(db, admin, unknown, { name: "x" }),
      () => deleteCalendar(db, admin, unknown),
    ]) {
      await expect(attempt()).rejects.toThrow(NotFoundError);
    }

    const { id: unit } = await db.orgUnits.create({ slug: "old", name: "Alt", parentId: null });
    const filter = { unit: [unit] };
    const calendar = await createCalendar(db, admin, { ...settings(city), filter });
    await db.orgUnits.delete(unit);
    expect((await listFilterChoices(db, admin, filter, now)).units).toContainEqual([unit, null]);
    await updateCalendar(db, admin, calendar.id, { name: "Neu", filter });
    // The calendar is empty then. It must not open up to all events.
    expect((await previewCalendar(db, filter, now)).items).toEqual([]);
  });

  test("records nothing if nothing changes", async () => {
    const filter = { category: ["Musik"], q: ["Chor"] };
    const calendar = await createCalendar(db, admin, { ...settings(city), filter });
    await updateCalendar(db, admin, calendar.id, {
      name: calendar.name,
      filter: { q: ["Chor"], category: ["Musik"] },
    });
    expect(await actionsOf(calendar.id)).toEqual(["calendar.created by Ada"]);
  });
});

test("the preview has the coming events of the link, and only public ones", async () => {
  const titles = async (filter: object) =>
    (await previewCalendar(db, filter, now)).items.map(({ event }) => event.title);
  expect(await titles({})).toEqual(["Konzert", "Probe"]);
  expect(await titles({ category: ["musik"] })).toEqual(["Konzert"]);
  expect((await previewCalendar(db, {}, now)).items[0]?.unit).toBe("Stadt › Musik");

  const { id: calendarId, slug } = await addCalendar(city);
  const feed = await readCalendarFeed(db, slug);
  expect(feed).toContain("SUMMARY:Konzert");
  expect(feed).not.toContain("SUMMARY:Probe");
  await setCalendarEnabled(db, admin, { calendarId, enabled: false });
  await expect(readCalendarFeed(db, slug)).rejects.toThrow(NotFoundError);
});

test("the preview ends after 20 dates", async () => {
  const source = await addSource(db, "many", { ownerUnitId: city });
  for (let day = 1; day <= 21; day++) {
    const time = evening(`2027-03-${String(day).padStart(2, "0")}`);
    await addEvent(db, source, { uid: String(day), title: `Tag ${day}`, time });
  }
  await publishEvents(db, now);
  const { items, hasMore } = await previewCalendar(db, { source: [source] }, now);
  expect(items).toHaveLength(20);
  expect(hasMore).toBe(true);
});

test("the names of sources without permission are shown only to those who may edit them", async () => {
  const names = async (access: Access, filter = {}) =>
    (await listFilterChoices(db, access, filter, now)).sources.map(([, name]) => name);
  expect(await names(admin)).toEqual(expect.arrayContaining(["open", "closed"]));
  expect(await names(editor)).toContain("open");
  expect(await names(editor)).not.toContain("closed");
  expect((await listFilterChoices(db, editor, { category: ["Alt"] }, now)).categories).toEqual([
    ["Musik", "Musik"],
    ["Alt", "Alt"],
  ]);
});
