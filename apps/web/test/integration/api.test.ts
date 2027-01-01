import { NO_ADDRESS } from "@calmeleon/core";
import { type Database, openDatabase } from "@calmeleon/db";
import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";
import { publishEvents } from "@calmeleon/pipeline";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import { createApp } from "../../src/api/app.ts";
import { expectDescribed, type OpenApi } from "../support/api-description.ts";
import { addEvent, addSource, evening } from "../support/stored-events.ts";

let server: TestDatabase;
let town: string;
let hall: string;
let room: string;
let database: Database;
let app: ReturnType<typeof createApp>;
let document: OpenApi;

interface Item {
  id: string;
  title: string | null;
  start: string;
}

const api = (path: string, init?: RequestInit) => app.request(`/api/v1${path}`, init);

/** Asks for `path` and checks that the answer is as the OpenAPI document describes `route`. */
async function ask<T>(route: string, path: string, status = 200): Promise<T> {
  return (await expectDescribed(document, { method: "get", route, status }, await api(path))) as T;
}

const list = (query = "", status?: number) =>
  ask<{ items: Item[]; nextCursor: string | null }>("/events", `/events${query}`, status);
const titles = async (query: string) => (await list(query)).items.map(({ title }) => title);

beforeAll(async () => {
  server = await startTestDatabase();
  database = openDatabase({ url: server.url });
  app = createApp(() => database);
  document = (await (await api("/openapi.json")).json()) as OpenApi;

  const city = await database.orgUnits.create({ slug: "city", name: "City", parentId: null });
  const music = await database.orgUnits.create({ slug: "music", name: "Music", parentId: city.id });
  const place = { parentId: null, aliases: [], ...NO_ADDRESS };
  const land = await database.places.create({ ...place, kind: "country", name: "Land" });
  town = (
    await database.places.create({ ...place, kind: "city", name: "Oldtown", parentId: land.id })
  ).id;
  hall = (
    await database.places.create({
      ...place,
      kind: "building",
      name: "Market hall",
      parentId: town,
      aliases: ["Market"],
      address: "Main street 1",
      latitude: 50.5,
      longitude: 11.25,
    })
  ).id;
  room = (
    await database.places.create({ ...place, kind: "room", name: "Blue room", parentId: hall })
  ).id;
  const cityFeed = await addSource(database, "city-feed", {
    name: "City feed",
    ownerUnitId: city.id,
  });
  const musicFeed = await addSource(database, "music-feed", { ownerUnitId: music.id });
  const closed = await addSource(database, "closed", {
    ownerUnitId: city.id,
    publishPermission: null,
  });

  await addEvent(database, cityFeed, {
    uid: "fair",
    title: "Fair",
    description: "With a <b>band</b>",
    location: "Market",
    categories: ["Festival"],
    url: "https://example.org/fair",
    organizer: { name: "Town hall", address: "mailto:fair@example.org" },
    time: { allDay: true, startsOn: "2027-03-10", endsOn: "2027-03-12" },
  });
  await addEvent(database, musicFeed, {
    uid: "choir",
    title: "Choir",
    categories: ["Music"],
    time: evening("2027-03-09"),
    recurrence: { rules: ["FREQ=WEEKLY;COUNT=3"], additional: [], excluded: [] },
  });
  await addEvent(database, musicFeed, {
    uid: "choir",
    recurrenceId: "2027-03-16T18:00:00Z",
    title: "Choir in the park",
    location: "Blue room, Market hall",
    time: evening("2027-03-17"),
  });
  await addEvent(database, musicFeed, {
    uid: "off",
    title: "Off",
    status: "cancelled",
    time: evening("2027-04-01"),
  });
  await addEvent(database, cityFeed, { uid: "untitled", time: evening("2027-04-02") });
  await addEvent(database, cityFeed, { uid: "p", title: "Private", visibility: "private" });
  await addEvent(database, cityFeed, { uid: "c", title: "Secret", visibility: "confidential" });
  await addEvent(database, closed, { uid: "n", title: "Not permitted" });
  await publishEvents(database, new Date("2027-03-01T12:00:00Z"));

  const calendar = { ownerUnitId: city.id, enabled: true };
  await database.publishedCalendars.create({
    ...calendar,
    slug: "feed-of-the-city",
    name: "City only",
    filter: { source: [cityFeed] },
  });
  await database.publishedCalendars.create({
    ...calendar,
    slug: "off",
    name: "Switched off",
    filter: {},
    enabled: false,
  });
});
afterAll(async () => {
  await database?.close();
  await server?.stop();
});

const everything = ["Choir", "Fair", "Choir in the park", "Choir", "Off", null];

describe("the list of events", () => {
  test("has every date of every public event, by start", async () => {
    expect(await titles("")).toEqual(everything);
  });

  test("describes each date", async () => {
    const { items } = await list("?to=2027-03-18");
    const unit = { path: "city/music", name: "Music" };
    expect(items).toMatchObject([
      {
        title: "Choir",
        start: "2027-03-09T18:00:00Z",
        recurring: true,
        unit,
        seriesId: null,
        place: null,
      },
      {
        title: "Fair",
        description: "With a <b>band</b>",
        organizer: "Town hall",
        location: "Market",
        place: { id: hall, name: "Market hall, Oldtown" },
        allDay: true,
        start: "2027-03-10",
        end: "2027-03-12",
        recurring: false,
        unit: { path: "city", name: "City" },
      },
      {
        title: "Choir in the park",
        start: "2027-03-17T18:00:00Z",
        end: "2027-03-17T20:00:00Z",
        // A room has the address and the coordinates of its building.
        place: {
          id: room,
          name: "Blue room, Market hall, Oldtown",
          address: "Main street 1",
          coordinates: { latitude: 50.5, longitude: 11.25 },
          mapUrl: "https://www.google.com/maps/search/?api=1&query=50.5%2C11.25",
        },
        timeZone: "Europe/Berlin",
        seriesId: items[0]!.id,
        recurring: true,
      },
    ]);
  });

  test.each<[string, (string | null)[]]>([
    ["?unit=city", everything],
    ["?unit=city/music", ["Choir", "Choir in the park", "Choir", "Off"]],
    ["?-unit=city/music", ["Fair", null]],
    ["?category=festival&category=music", ["Choir", "Fair", "Choir"]],
    ["?unit=city/music&q=PARK", ["Choir in the park"]],
    ["?location=mark", ["Fair", "Choir in the park"]],
    ["?location=MAIN%20street", ["Fair", "Choir in the park"]],
    ["?location=nowhere", []],
    ["?calendar=feed-of-the-city", ["Fair", null]],
    ["?calendar=feed-of-the-city&q=band", ["Fair"]],
    // The second day of the fair, and the whole day in Berlin
    ["?from=2027-03-11&to=2027-03-12", ["Fair"]],
    ["?from=2027-03-17T19:00:00%2B01:00&to=2027-03-17T18:00:01Z", ["Choir in the park"]],
    ["?from=2028-01-01", []],
  ])("%s", async (query, expected) => {
    expect(await titles(query)).toEqual(expected);
  });

  test("can be filtered by a place, including what is inside of it", async () => {
    expect(await titles(`?place=${town}`)).toEqual(["Fair", "Choir in the park"]);
    expect(await titles(`?place=${room}`)).toEqual(["Choir in the park"]);
    expect(await titles(`?-place=${hall}`)).toEqual(["Choir", "Choir", "Off", null]);
  });

  test("comes in pages", async () => {
    const collected: Item[] = [];
    let cursor: string | null = "";
    while (cursor !== null) {
      const page = await list(`?limit=4${cursor && `&cursor=${cursor}`}`);
      expect(page.items.length).toBeLessThanOrEqual(4);
      collected.push(...page.items);
      cursor = page.nextCursor;
    }
    expect(collected).toEqual((await list()).items);
  });

  test.each([
    ["?colour=red", "colour", "unknown-parameter"],
    ["?source=city-feed", "source", "unknown-parameter"],
    ["?unit=", "unit", "invalid-value"],
    ["?unit=city/theatre", "unit", "unknown-value"],
    ["?-unit=city&-unit=nowhere", "-unit", "unknown-value"],
    ["?place=nowhere", "place", "unknown-value"],
    ["?calendar=off", "calendar", "unknown-value"],
    ["?calendar=missing", "calendar", "unknown-value"],
    ["?from=tomorrow", "from", "invalid-value"],
    ["?from=2027-02-30", "from", "invalid-value"],
    ["?from=0000-01-01", "from", "invalid-value"],
    ["?from=2027-03-01&from=2027-03-02", "from", "invalid-value"],
    ["?from=2027-03-02&to=2027-03-01", "to", "invalid-value"],
    ["?limit=0", "limit", "invalid-value"],
    ["?limit=201", "limit", "invalid-value"],
    ["?cursor=abc", "cursor", "invalid-value"],
    [`?q=${"x".repeat(201)}`, "q", "invalid-value"],
  ])("refuses %s", async (query, parameter, code) => {
    expect(await list(query, 400)).toEqual({
      type: "about:blank",
      title: "Some parameters are not valid",
      status: 400,
      code: "invalid-query",
      errors: [{ parameter, code }],
    });
  });
});

test("the places are listed with what is their own", async () => {
  const { items } = await ask<{ items: object[] }>("/places", "/places");
  expect(items).toHaveLength(4);
  expect(items).toContainEqual({
    id: hall,
    kind: "building",
    name: "Market hall",
    aliases: ["Market"],
    parentId: town,
    address: "Main street 1",
    coordinates: { latitude: 50.5, longitude: 11.25 },
    mapUrl: null,
  });
  expect(items).toContainEqual(
    expect.objectContaining({ id: room, parentId: hall, address: null, coordinates: null }),
  );
});

describe("a single event", () => {
  const get = (id: string, status?: number) => ask<object>("/events/{id}", `/events/${id}`, status);

  test("names its sources and dates, but no address of a person or source", async () => {
    const { items } = await list("?q=choir");
    const series = await get(items[0]!.id);
    expect(series).toMatchObject({
      title: "Choir",
      sources: ["music-feed"],
      // The second date was moved and is an event of its own.
      occurrences: [{ start: "2027-03-09T18:00:00Z" }, { start: "2027-03-23T18:00:00Z" }],
    });
    const fair = await get((await list("?q=fair")).items[0]!.id);
    expect(fair).toMatchObject({ organizer: "Town hall", sources: ["City feed"] });
    expect(JSON.stringify([series, fair])).not.toMatch(/fair@|secret-token/);
  });

  test("that is hidden cannot be told from one that does not exist", async () => {
    const all = await database.events.listAll();
    const hidden = all.filter(({ title }) => /^(Private|Secret|Not permitted)$/.test(title));
    expect(hidden).toHaveLength(3);
    const missing = { status: 404, code: "not-found" };
    for (const { id } of hidden) expect(await get(id, 404)).toMatchObject(missing);
    expect(await get(crypto.randomUUID(), 404)).toMatchObject(missing);
    expect(await get("nonsense", 404)).toMatchObject(missing);
  });
});

test("units are listed with their paths", async () => {
  const noAddress = { address: null, coordinates: null, mapUrl: null };
  const id = expect.any(String) as string;
  expect(await ask("/units", "/units")).toEqual({
    items: [
      { id, path: "city", name: "City", parent: null, ...noAddress },
      { id, path: "city/music", name: "Music", parent: "city", ...noAddress },
    ],
  });
});

test("only calendars that are switched on are listed", async () => {
  expect(await ask("/calendars", "/calendars")).toEqual({
    items: [{ slug: "feed-of-the-city", name: "City only", unit: { path: "city", name: "City" } }],
  });
});

test("the OpenAPI document has every route and parameter", () => {
  expect(Object.keys(document.paths)).toEqual(
    expect.arrayContaining(["/events", "/events/{id}", "/units", "/calendars"]),
  );
  const parameters = document.paths["/events"]!["get"]!.parameters!;
  expect(parameters.map(({ name }) => name)).toEqual(
    expect.arrayContaining(["from", "to", "calendar", "unit", "-unit", "q", "limit", "cursor"]),
  );
  expect(parameters.filter(({ required }) => required)).toEqual([]);
});

test("an answer that has not changed is not sent again", async () => {
  const first = await api("/units");
  const etag = first.headers.get("etag")!;
  expect(first.headers.get("cache-control")).toBe("public, no-cache");

  const second = await api("/units", { headers: { "If-None-Match": etag } });
  expect(second.status).toBe(304);
  expect(second.headers.get("cache-control")).toBe("public, no-cache");
  expect(await second.text()).toBe("");
});

describe("errors", () => {
  const problemOf = async (other: ReturnType<typeof createApp>, path: string) => {
    const response = await other.request(path);
    expect(response.headers.get("content-type")).toBe("application/problem+json");
    expect(response.headers.get("cache-control")).toBe("no-store");
    return (await response.json()) as object;
  };

  test("an unknown address", async () => {
    expect(await problemOf(app, "/api/v1/nothing")).toMatchObject({
      status: 404,
      code: "not-found",
    });
  });

  test("no database", async () => {
    const withoutDatabase = createApp(() => null);
    const problem = { status: 503, code: "unavailable" };
    expect(await problemOf(withoutDatabase, "/api/v1/events")).toMatchObject(problem);
  });

  test("a fault inside is logged and not shown", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = createApp(() => {
      throw new Error("password");
    });
    const problem = await problemOf(broken, "/api/v1/events");
    expect(problem).toMatchObject({ status: 500, code: "internal" });
    expect(JSON.stringify(problem)).not.toContain("password");
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});
