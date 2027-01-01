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
