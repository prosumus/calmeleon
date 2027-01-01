import { NO_ADDRESS, parseFeed, type SourceEvent } from "@calmeleon/core";
import { type Database, openDatabase } from "@calmeleon/db";
import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";
import { publishEvents } from "@calmeleon/pipeline";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { createApp } from "../../src/api/app.ts";
import { addEvent, addSource, evening } from "../support/stored-events.ts";

let server: TestDatabase;
let database: Database;
let app: ReturnType<typeof createApp>;
let calendarId: string;

const now = new Date("2027-03-01T12:00:00Z");

async function readText(path: string): Promise<string> {
  const response = await app.request(path);
  expect(response.status, path).toBe(200);
  expect(response.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
  return response.text();
}
/** Reads a feed as a subscriber would; nothing in it may be a problem. */
async function subscribe(path: string): Promise<SourceEvent[]> {
  const { events, problems } = parseFeed(await readText(path));
  expect(problems).toEqual([]);
  return events;
}
const titles = (events: SourceEvent[]) => events.map(({ title }) => title).sort();

beforeAll(async () => {
  server = await startTestDatabase();
  database = openDatabase({ url: server.url });
  app = createApp(() => database);

  const city = await database.orgUnits.create({ slug: "city", name: "City", parentId: null });
  const music = await database.orgUnits.create({ slug: "music", name: "Music", parentId: city.id });
  const feed = await addSource(database, "feed", { ownerUnitId: city.id });
  const musicFeed = await addSource(database, "music-feed", { ownerUnitId: music.id });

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
  await database.places.create({
    ...place,
    kind: "building",
    name: "Market hall",
    parentId: town.id,
    address: "Main street 1",
    latitude: 50.5,
    longitude: 11.25,
    mapUrl: "https://maps.example.org/hall",
  });
  await addEvent(database, feed, {
    uid: "fair",
    title: "Fair",
    location: "Market hall",
    categories: ["Festival"],
    organizer: { name: "Town hall", address: "mailto:fair@example.org" },
  });
  await addEvent(database, feed, { uid: "run", title: "Run", status: "cancelled" });
  await addEvent(database, feed, { uid: "secret", title: "Secret", visibility: "private" });
  await addEvent(database, musicFeed, {
    uid: "choir",
    title: "Choir",
    categories: ["Festival"],
    time: evening("2027-03-16"),
    recurrence: { rules: ["FREQ=WEEKLY;COUNT=4"], additional: [], excluded: [] },
  });
  await addEvent(database, musicFeed, {
    uid: "choir",
    recurrenceId: "2027-03-23T18:00:00Z",
    title: "Choir outdoors",
    categories: ["Festival"],
    time: evening("2027-03-24"),
  });
  await addEvent(database, musicFeed, {
    uid: "choir",
    recurrenceId: "2027-03-30T17:00:00Z",
    title: "Choir in private",
    visibility: "private",
    time: evening("2027-03-31"),
  });
  const freeFeed = await addSource(database, "free-feed", { ownerUnitId: null });
  await addEvent(database, freeFeed, { uid: "flea", title: "Flea market" });
  await publishEvents(database, now);

  const calendar = { ownerUnitId: city.id };
  await database.publishedCalendars.create({
    ...calendar,
    slug: "festival",
    name: "Festival, all",
    filter: { category: ["Festival"] },
  });
  const created = await database.publishedCalendars.create({
    ...calendar,
    slug: "music",
    name: "Music",
    filter: { source: [musicFeed] },
  });
  calendarId = created.id;
});
afterAll(async () => {
  await database?.close();
  await server?.stop();
});

test("two calendars with overlapping filters give an event the same identifier", async () => {
  const text = await readText("/feeds/festival.ics");
  expect(parseFeed(text).name).toBe("Festival, all");
  const festival = await subscribe("/feeds/festival.ics");
  const music = await subscribe("/feeds/music.ics");

  expect(titles(festival)).toEqual(["Choir", "Choir outdoors", "Fair"]);
  expect(titles(music)).toEqual(["Choir", "Choir outdoors"]);
  const uids = new Set(music.map(({ uid }) => uid));
  expect(uids.size).toBe(1);
  expect(festival.filter(({ uid }) => uids.has(uid))).toHaveLength(2);
});

test("a series keeps its rule, its zone and its changes, and leaves out a private date", async () => {
  const [series, change] = await subscribe("/feeds/music.ics");
  expect(series).toMatchObject({
    title: "Choir",
    time: evening("2027-03-16"),
    recurrence: { rules: ["FREQ=WEEKLY;COUNT=4"], excluded: ["2027-03-30T17:00:00Z"] },
    categories: ["Festival", "city/music"],
  });
  expect(change).toMatchObject({
    title: "Choir outdoors",
    recurrenceId: "2027-03-23T18:00:00Z",
    time: evening("2027-03-24"),
  });
  const text = await readText("/feeds/music.ics");
  expect(text).toContain("X-CALMELEON-UNIT:city/music");
  expect(text).toContain("DTSTART;TZID=Europe/Berlin:20270316T190000");
});

test("an event of a source without a unit is published, but not under any unit", async () => {
  const text = await readText("/feeds/events.ics?q=flea");
  expect(text).toContain("SUMMARY:Flea market");
  expect(text).not.toContain("X-CALMELEON-UNIT");
  expect(titles(await subscribe("/feeds/events.ics?-unit=city"))).toEqual(["Flea market"]);
  expect(titles(await subscribe("/feeds/events.ics?unit=city"))).not.toContain("Flea market");
  const response = await app.request("/api/v1/events?q=flea");
  expect(await response.json()).toMatchObject({ items: [{ title: "Flea market", unit: null }] });
});

test.each([
  "",
  "?unit=city",
  "?unit=city/music",
  "?-unit=city/music&q=r",
  "?category=festival&q=out",
])("a visitor's link with the filter %o has the events of the API", async (query) => {
  const response = await app.request(`/api/v1/events${query}`);
  const { items } = (await response.json()) as {
    items: { id: string; seriesId: string | null; title: string }[];
  };
  const expected = new Map(items.map(({ id, seriesId, title }) => [id, [seriesId ?? id, title]]));
  const events = await subscribe(`/feeds/events.ics${query}`);
  expect(expected.size).toBeGreaterThan(0);
  expect(events.map(({ uid, title }) => [uid, title]).sort()).toEqual(
    [...expected.values()].sort(),
  );
});

test("the place has its address, its coordinates and a link to the map", async () => {
  const text = (await readText("/feeds/festival.ics")).replaceAll("\r\n ", "");
  expect(text).toContain(
    'LOCATION;ALTREP="https://maps.example.org/hall":Market hall\\, Main street 1\\, Oldtown',
  );
  expect(text).toContain("GEO:50.5;11.25");
  const fair = (await subscribe("/feeds/festival.ics")).find(({ title }) => title === "Fair");
  expect(fair?.description).toBe("https://maps.example.org/hall");
});

test("private events and addresses never appear, and cancelled ones say so", async () => {
  const text = await readText("/feeds/events.ics");
  expect(text).not.toMatch(/secret|private|fair@/i);
  const run = (await subscribe("/feeds/events.ics")).find(({ title }) => title === "Run");
  expect(run?.status).toBe("cancelled");
});

test("another filter changes the events and keeps the link", async () => {
  const before = await database.publishedCalendars.get(calendarId);
  const request = async (etag: string | null) =>
    app.request("/feeds/music.ics", etag === null ? {} : { headers: { "If-None-Match": etag } });

  const etag = (await request(null)).headers.get("etag");
  expect((await request(etag)).status).toBe(304);

  await database.publishedCalendars.update(calendarId, { filter: { q: ["fair"] } });
  expect((await request(etag)).status).toBe(200);
  expect(titles(await subscribe("/feeds/music.ics"))).toEqual(["Fair"]);

  await database.publishedCalendars.update(calendarId, { filter: before!.filter });
  expect((await request(etag)).status).toBe(304);

  await database.publishedCalendars.update(calendarId, { enabled: false });
  expect((await request(etag)).status).toBe(404);
  await database.publishedCalendars.update(calendarId, { enabled: true });
});

describe("refused is", () => {
  test.each([
    ["an unknown field", "/feeds/events.ics?colour=red", 400, "colour"],
    ["a source, which only editors can choose", "/feeds/events.ics?source=feed", 400, "source"],
    ["an unknown unit", "/feeds/events.ics?unit=nowhere", 400, "unit"],
    ["an empty value", "/feeds/events.ics?category=", 400, "category"],
    ["a filter for a published calendar", "/feeds/music.ics?q=choir", 400, "q"],
    ["an unknown calendar", "/feeds/theatre.ics", 404, undefined],
    ["another file", "/feeds/music.txt", 404, undefined],
  ])("%s", async (_name, path, status, parameter) => {
    const response = await app.request(path);
    expect(response.status).toBe(status);
    expect(response.headers.get("content-type")).toBe("application/problem+json");
    const problem = (await response.json()) as { errors?: { parameter: string }[] };
    expect(problem.errors?.map((error) => error.parameter)).toEqual(parameter && [parameter]);
  });
});
