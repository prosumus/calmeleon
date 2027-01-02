import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, expect, test } from "vitest";

import { openDatabase, type Database, type EventSearch } from "../../src/index.ts";
import { startTestDatabase, type TestDatabase } from "../support/test-database.ts";

let server: TestDatabase;
let database: Database;
let unitId: string;

const now = new Date("2027-03-01T12:00:00Z");
const ids: Record<string, string> = {};

async function add(
  title: string,
  dates: string[],
  changes: Partial<Parameters<Database["events"]["createAll"]>[0][number]> = {},
) {
  const id = (ids[title] = randomUUID());
  const at = (date: string) => new Date(`${date}T18:00:00Z`);
  await database.events.createAll([
    {
      id,
      title,
      description: null,
      location: null,
      url: null,
      organizerName: null,
      categories: [],
      latitude: null,
      longitude: null,
      startsAt: at(dates[0]!),
      endsAt: at(dates[0]!),
      allDay: false,
      startsOn: null,
      endsOn: null,
      timeZone: "UTC",
      status: "confirmed",
      visibility: "public",
      recurrence: null,
      recurrenceId: null,
      seriesId: null,
      unitId: null,
      placeId: null,
      withdrawnAt: null,
      sourceValues: null,
      originId: null,
      ...changes,
    },
  ]);
  await database.eventOccurrences.replace(
    new Map([
      [
        id,
        dates.map((date) => ({
          startsAt: `${date}T18:00:00Z`,
          endsAt: `${date}T18:00:00Z`,
          startsOn: null,
          endsOn: null,
        })),
      ],
    ]),
  );
}

beforeAll(async () => {
  server = await startTestDatabase();
  database = openDatabase({ url: server.url });
  unitId = (await database.orgUnits.create({ slug: "music", name: "Music", parentId: null })).id;
  await add("Long ago", ["2026-01-01"]);
  await add("Yesterday", ["2027-02-28"]);
  await add("Tomorrow", ["2027-03-02"], { unitId, location: "Große Straße" });
  await add("Series", ["2026-12-01", "2027-03-01", "2027-03-08"], {
    sourceValues: { title: "Course", location: null },
  });
  await add("Withdrawn", ["2027-03-03"], { withdrawnAt: now });
  for (const [title, field, sourceValue] of [
    ["Series", "title", "Course"],
    ["Yesterday", "title", "Old"],
  ] as const) {
    await database.eventCorrections.set({
      eventId: ids[title]!,
      field,
      value: title,
      sourceValue,
      editedById: null,
    });
  }
});
afterAll(async () => {
  await database?.close();
  await server?.stop();
});

const search = (changes: Partial<EventSearch> = {}) =>
  database.events.search({
    unitIds: null,
    text: "",
    selection: "all",
    now,
    limit: 10,
    offset: 0,
    ...changes,
  });
const titles = async (changes: Partial<EventSearch>) =>
  (await search(changes)).items.map(({ event }) => event.title);

test("orders by the next date, then the past from the latest", async () => {
  const { items, count } = await search();
  expect(count).toBe(4);
  expect(items.map(({ event, next }) => [event.title, next?.startsAt ?? null])).toEqual([
    ["Series", new Date("2027-03-01T18:00:00Z")],
    ["Tomorrow", new Date("2027-03-02T18:00:00Z")],
    ["Yesterday", null],
    ["Long ago", null],
  ]);
  expect(await titles({ selection: "upcoming" })).toEqual(["Series", "Tomorrow"]);
});

test("gives one page, with the number of all", async () => {
  const page = await search({ limit: 1, offset: 1 });
  expect(page).toMatchObject({ count: 4, items: [{ event: { title: "Tomorrow" } }] });
  expect(await search({ offset: 10 })).toEqual({ count: 0, items: [] });
});

test.each([
  ["yester", ["Yesterday"]],
  ["GROSSE strasse", ["Tomorrow"]],
  ["%", []],
])("finds %j in title and place", async (text, expected) => {
  expect(await titles({ text })).toEqual(expected);
});

test("finds only events of the given units", async () => {
  expect(await titles({ unitIds: [unitId] })).toEqual(["Tomorrow"]);
  expect(await titles({ unitIds: [] })).toEqual([]);
});

test("finds corrected events, and those whose source has changed since", async () => {
  expect(await titles({ selection: "corrected" })).toEqual(["Series", "Yesterday"]);
  expect(await titles({ selection: "source-changed" })).toEqual([]);

  const eventId = ids["Series"]!;
  const correction = { eventId, field: "title", value: "Series", editedById: null } as const;
  await database.eventCorrections.set({ ...correction, sourceValue: null });
  expect(await titles({ selection: "source-changed" })).toEqual(["Series"]);
  // The source has become empty.
  await database.eventCorrections.set({ ...correction, field: "location", sourceValue: "Hall" });
  await database.eventCorrections.set({ ...correction, sourceValue: "Course" });
  expect(await titles({ selection: "source-changed" })).toEqual(["Series"]);
  await database.eventCorrections.set({ ...correction, field: "location", sourceValue: null });
  expect(await titles({ selection: "source-changed" })).toEqual([]);
});

test("finds events without a unit, except hidden ones", async () => {
  const date = ["2027-03-06"];
  const unit = await database.orgUnits.create({ slug: "owner", name: "Owner", parentId: null });
  await add("Owned", date, { unitId: unit.id });
  await add("Nobody's", date, { unitId: null });
  await add("Nobody's secret", date, { unitId: null, visibility: "private" });

  const found = await titles({ selection: "without-unit" });
  expect(found).toContain("Nobody's");
  expect(found).not.toContain("Owned");
  expect(found).not.toContain("Nobody's secret");
  expect(await titles({ selection: "without-unit", unitIds: [unit.id] })).toEqual([]);
});

test("finds events without a place, and counts the texts of upcoming ones", async () => {
  const country = { kind: "country", name: "Land", parentId: null, aliases: [] } as const;
  const empty = { address: null, latitude: null, longitude: null, mapUrl: null };
  const place = await database.places.create({ ...country, ...empty });
  const date = ["2027-03-05"];
  await add("Placed", date, { location: "Hall", placeId: place.id });
  await add("Lost", date, { location: "Hall" });
  await add("Lost too", date, { location: "Hall" });
  await add("Hidden", date, { visibility: "private" });
  await add("Corrected", date, { location: "Elsewhere" });
  await database.eventCorrections.set({
    eventId: ids["Corrected"]!,
    field: "placeId",
    value: null,
    sourceValue: null,
    editedById: null,
  });

  const without = await titles({ selection: "without-place" });
  expect(without).toEqual(expect.arrayContaining(["Lost", "Lost too", "Corrected"]));
  expect(without).not.toContain("Placed");
  expect(without).not.toContain("Hidden");
  const texts = await database.events.listLocations(now);
  expect(texts.filter(({ text }) => text !== "Große Straße")).toEqual([
    { text: "Hall", placeId: null, events: 2 },
    { text: "Hall", placeId: place.id, events: 1 },
  ]);
});
