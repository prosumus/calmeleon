import { randomUUID } from "node:crypto";

import { createAccess } from "@calmeleon/core";
import { type JobQueue, JobQueueUnavailableError } from "@calmeleon/db";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

import { createApp } from "../../src/api/app.ts";
import { createApiToken } from "../../src/server/api-tokens.ts";
import { readAuthSettings } from "../../src/server/auth-settings.ts";
import { createRuntime } from "../../src/server/runtime.ts";
import { expectDescribed, type OpenApi } from "../support/api-description.ts";
import { type LoginEnvironment, startLoginEnvironment } from "../support/login-environment.ts";
import { Visitor } from "../support/visitor.ts";
import { freePort, startWebServer, type WebServer } from "../support/web-server.ts";

// What editors can do over HTTP. Most requests go to the API in this process, where only the way
// to the worker is replaced. The last tests use the built website.
let environment: LoginEnvironment;
let server: WebServer;
let app: ReturnType<typeof createApp>;
let document: OpenApi;
let city: string;
let music: string;
/** Tokens of an admin and of an editor of "music", which is below "city". */
let admin: string;
let editor: string;

const queue = {
  requestSync: vi.fn<JobQueue["requestSync"]>(),
  requestPublish: vi.fn<JobQueue["requestPublish"]>(),
  requestSuggestions: vi.fn<JobQueue["requestSuggestions"]>(),
  testFeed: vi.fn<JobQueue["testFeed"]>(),
  lookUpAddress: vi.fn<JobQueue["lookUpAddress"]>(),
  close: vi.fn<JobQueue["close"]>(),
} satisfies JobQueue;

beforeAll(async () => {
  const port = await freePort();
  environment = await startLoginEnvironment(`http://127.0.0.1:${port}`);
  server = await startWebServer(port, environment.env);
  const { database, env } = environment;
  const runtime = createRuntime(database, queue, readAuthSettings(env)!);
  app = createApp(
    () => database,
    () => runtime,
  );
  document = (await (await app.request("/api/v1/openapi.json")).json()) as OpenApi;

  city = (await database.orgUnits.create({ slug: "city", name: "City", parentId: null })).id;
  music = (await database.orgUnits.create({ slug: "music", name: "Music", parentId: city })).id;
  const tokenOf = async (userId: string) => {
    const access = createAccess({ userId, isAdmin: false, unitIds: [] });
    return (await createApiToken(database, access, { name: "Test", expiresAt: null })).secret;
  };
  const adminId = (await database.users.getByUsername("admin"))!.id;
  const editorId = await environment.addUser("eve");
  await database.unitMemberships.grant({ userId: editorId, unitId: music, grantedById: adminId });
  [admin, editor] = [await tokenOf(adminId), await tokenOf(editorId)];
}, 120_000);
afterAll(async () => {
  await server?.stop();
  await environment?.stop();
});
beforeEach(() => {
  vi.resetAllMocks();
  queue.requestSync.mockResolvedValue(true);
});

type Method = "GET" | "POST" | "PATCH" | "DELETE";

/** Sends a request with a token and checks the answer against the OpenAPI document. */
async function call<T = { id: string }>(
  token: string | null,
  method: Method,
  path: string,
  status: number,
  body?: unknown,
): Promise<T> {
  const route = path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/, "{id}");
  const response = await app.request(`/api/v1${path}`, {
    method,
    headers: {
      ...(token !== null && { Authorization: `Bearer ${token}` }),
      ...(body !== undefined && { "Content-Type": "application/json" }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  expect(response.headers.get("cache-control")).toMatch(/no-store/);
  return (await expectDescribed(document, { method, route, status }, response)) as T;
}

const slug = () => `s-${randomUUID()}`;
const newSource = (ownerUnitId: string) => ({
  name: "Source",
  slug: slug(),
  url: "webcal://example.org/secret-token.ics",
  ownerUnitId,
});
const newCalendar = (ownerUnitId: string) => ({
  name: "Calendar",
  slug: slug(),
  ownerUnitId,
  filter: { unit: [music], "-category": ["Internal"] },
});
const idsOf = ({ items }: { items: { id: string }[] }) => items.map(({ id }) => id);
const lastAction = async (type: string, id: string) =>
  (await environment.database.auditLog.listByTarget(type, id)).at(-1)?.action;

test("editors manage the sources of their units", async () => {
  const input = newSource(music);
  const source = await call(editor, "POST", "/sources", 201, input);
  const { id } = source;
  const path = `/sources/${id}`;
  expect(source).toEqual({
    ...input,
    id,
    url: "https://example.org/secret-token.ics",
    defaultUnitId: null,
    defaultPlaceId: null,
    intervalMinutes: 60,
    priority: 0,
    timeZone: "Europe/Berlin",
    publishPermission: null,
    enabled: true,
  });
  expect(await call(editor, "GET", path, 200)).toEqual(source);

  const changes = { publishPermission: "Mail of 1 January", enabled: false };
  expect(await call(editor, "PATCH", path, 200, changes)).toEqual({ ...source, ...changes });
  expect(queue.requestPublish).toHaveBeenCalledOnce();
  const log = await environment.database.auditLog.listByTarget("Source", id);
  expect(log.map(({ action }) => action)).toEqual([
    "source.created",
    "source.updated",
    "source.paused",
  ]);
  expect(JSON.stringify(log)).not.toContain("secret-token");

  await call(editor, "POST", `${path}/sync`, 202, {});
  expect(queue.requestSync).toHaveBeenCalledWith({ sourceId: id });
  queue.requestSync.mockResolvedValue(false);
  expect(await call(editor, "POST", `${path}/sync`, 409, {})).toMatchObject({ code: "sync-busy" });

  await call(editor, "DELETE", path, 204);
  await call(editor, "GET", path, 404);
});

test("admins manage sources without a unit", async () => {
  const input = { ...newSource(music), ownerUnitId: undefined };
  const source = await call(admin, "POST", "/sources", 201, input);
  const path = `/sources/${source.id}`;
  expect(source).toMatchObject({ ownerUnitId: null });
  await call(editor, "GET", path, 404);

  expect(await call(admin, "PATCH", path, 200, { ownerUnitId: music })).toMatchObject({
    ownerUnitId: music,
  });
  await call(editor, "PATCH", path, 403, { ownerUnitId: null });
  expect(await call(admin, "PATCH", path, 200, { ownerUnitId: null })).toEqual(source);
});

test("a held run is shown and confirmed", async () => {
  const { id } = await call(admin, "POST", "/sources", 201, newSource(city));
  const sync = `/sources/${id}/sync`;
  const refused = await call(admin, "POST", sync, 409, { acceptedRemovals: 3 });
  expect(refused).toMatchObject({ code: "not-held" });

  const { syncRuns } = environment.database;
  const run = await syncRuns.start(id, new Date("2027-01-01T12:00:00Z"));
  const counts = { received: 1, added: 0, changed: 0, removed: 3, skipped: 0 };
  const finishedAt = new Date("2027-01-01T12:00:01Z");
  await syncRuns.finish(run.id, { ...counts, outcome: "held" }, finishedAt);
  const held = { outcome: "held", ...counts, startedAt: "2027-01-01T12:00:00.000Z", error: null };
  const { items } = await call<{ items: object[] }>(admin, "GET", `/sources/${id}/runs`, 200);
  expect(items).toMatchObject([held]);
  const list = await call<{ items: { id: string; lastRun: object }[] }>(
    admin,
    "GET",
    "/sources",
    200,
  );
  expect(list.items.find((source) => source.id === id)?.lastRun).toMatchObject(held);

  await call(admin, "POST", sync, 202, { acceptedRemovals: 3 });
  expect(queue.requestSync).toHaveBeenCalledWith({ sourceId: id, acceptedRemovals: 3 });
});

test("editors manage units below theirs", async () => {
  const input = { name: "Choir", slug: slug(), parentId: music };
  const unit = await call(editor, "POST", "/units", 201, input);
  const { id } = unit;
  const path = `/units/${id}`;
  expect(unit).toEqual({
    id,
    name: "Choir",
    path: `city/music/${input.slug}`,
    parent: "city/music",
    address: null,
    coordinates: null,
    mapUrl: null,
  });
  const name = { name: "Big choir" };
  expect(await call(editor, "PATCH", path, 200, name)).toEqual({ ...unit, ...name });

  const address = {
    address: "Markt 1, 12345 Musterstadt",
    coordinates: { latitude: 50.5, longitude: 11.25 },
    mapUrl: "https://maps.example.org/markt",
  };
  expect(await call(editor, "PATCH", path, 200, address)).toMatchObject({ ...name, ...address });
  const without = { ...address, coordinates: null };
  expect(await call(editor, "PATCH", path, 200, { coordinates: null })).toMatchObject(without);

  // Both at once: to the top, under another name.
  const moved = await call(admin, "PATCH", path, 200, { slug: `${input.slug}-2`, parentId: null });
  expect(moved).toMatchObject({ path: `${input.slug}-2`, parent: null, name: "Big choir" });
  const log = await environment.database.auditLog.listByTarget("OrgUnit", id);
  expect(log.map(({ action }) => action)).toEqual([
    "unit.created",
    "unit.renamed",
    "unit.address-changed",
    "unit.address-changed",
    "unit.renamed",
    "unit.moved",
  ]);
  await call(admin, "DELETE", path, 204);
  expect(await lastAction("OrgUnit", id)).toBe("unit.deleted");
});

test("admins manage places", async () => {
  const land = { kind: "country", name: slug(), parentId: null };
  const country = await call(admin, "POST", "/places", 201, land);
  const city = { kind: "city", name: "Oldtown", parentId: country.id };
  const { id: parentId } = await call(admin, "POST", "/places", 201, city);
  const input = {
    kind: "building",
    name: "Town hall",
    parentId,
    aliases: ["Hall"],
    address: "Market 1",
    coordinates: { latitude: 50.5, longitude: 11.25 },
    mapUrl: "https://maps.example.org/hall",
  };
  const place = await call(admin, "POST", "/places", 201, input);
  expect(place).toEqual({ ...input, id: place.id });
  const path = `/places/${place.id}`;
  const changes = { name: "Old hall", coordinates: null };
  expect(await call(admin, "PATCH", path, 200, changes)).toEqual({ ...place, ...changes });
  expect(queue.requestPublish).toHaveBeenCalled();
  await call(admin, "DELETE", path, 204);
  expect(await call(admin, "PATCH", path, 404, changes)).toMatchObject({ code: "not-found" });
});

test("editors manage the published calendars of their units", async () => {
  const input = newCalendar(music);
  const calendar = await call(editor, "POST", "/calendars", 201, input);
  const { id } = calendar;
  const path = `/calendars/${id}`;
  expect(calendar).toEqual({ ...input, id, enabled: true });

  const changes = { filter: { q: ["Choir"] }, enabled: false };
  expect(await call(editor, "PATCH", path, 200, changes)).toEqual({ ...calendar, ...changes });
  expect(await call(editor, "GET", path, 200)).toMatchObject(changes);
  // The public list leaves it out now.
  expect(idsOf(await call(editor, "GET", "/calendars/editable", 200))).toContain(id);
  const open = (await (await app.request("/api/v1/calendars")).json()) as { items: object[] };
  expect(JSON.stringify(open)).not.toContain(input.slug);

  await call(editor, "DELETE", path, 204);
  expect(await lastAction("PublishedCalendar", id)).toBe("calendar.deleted");
});

describe("without the right", () => {
  let source: string;
  let calendar: string;
  let place: string;

  beforeAll(async () => {
    queue.requestSync.mockResolvedValue(true);
    source = (await call(admin, "POST", "/sources", 201, newSource(city))).id;
    calendar = (await call(admin, "POST", "/calendars", 201, newCalendar(city))).id;
    place = (
      await call(admin, "POST", "/places", 201, { kind: "country", name: slug(), parentId: null })
    ).id;
  });

  const writes = (): [Method, string, unknown?][] => [
    ["POST", "/sources", newSource(city)],
    ["POST", "/sources", { ...newSource(music), ownerUnitId: null }],
    ["PATCH", `/sources/${source}`, { name: "x" }],
    ["PATCH", `/sources/${source}`, { ownerUnitId: music }],
    ["DELETE", `/sources/${source}`],
    ["POST", `/sources/${source}/sync`, {}],
    ["POST", `/sources/${source}/sync`, { acceptedRemovals: 1 }],
    ["POST", "/units", { name: "x", slug: slug(), parentId: city }],
    ["POST", "/units", { name: "x", slug: slug() }],
    ["PATCH", `/units/${city}`, { name: "x" }],
    ["PATCH", `/units/${music}`, { parentId: null }],
    ["PATCH", `/units/${music}`, { name: "x", parentId: null }],
    ["DELETE", `/units/${music}`],
    ["POST", "/places", { kind: "country", name: "x", parentId: null }],
    ["PATCH", `/places/${place}`, { name: "x" }],
    ["DELETE", `/places/${place}`],
    ["POST", "/calendars", newCalendar(city)],
    ["PATCH", `/calendars/${calendar}`, { name: "x" }],
    ["PATCH", `/calendars/${calendar}`, { ownerUnitId: music }],
    ["DELETE", `/calendars/${calendar}`],
  ];
  const state = async () => {
    const { sources, orgUnits, places, publishedCalendars } = environment.database;
    return Promise.all([sources, orgUnits, places, publishedCalendars].map((each) => each.list()));
  };

  test("nothing changes, and foreign objects are not listed", async () => {
    const before = await state();
    for (const [method, path, body] of writes()) {
      const problem = await call(editor, method, path, 403, body);
      expect(problem, `${method} ${path}`).toMatchObject({ code: "forbidden" });
    }
    expect(await state()).toEqual(before);
    expect(queue.requestSync).not.toHaveBeenCalled();

    for (const path of [
      `/sources/${source}`,
      `/sources/${source}/runs`,
      `/calendars/${calendar}`,
    ]) {
      await call(editor, "GET", path, 404);
    }
    expect(idsOf(await call(editor, "GET", "/sources", 200))).not.toContain(source);
    expect(idsOf(await call(editor, "GET", "/calendars/editable", 200))).not.toContain(calendar);
  });

  test("nobody gets in without a valid token, whatever they send", async () => {
    const before = await state();
    const reads: [Method, string, unknown?][] = [
      ["GET", "/sources"],
      ["GET", `/sources/${source}`],
      ["GET", `/sources/${source}/runs`],
      ["GET", "/calendars/editable"],
      ["GET", `/calendars/${calendar}`],
    ];
    for (const token of [null, "calmeleon_wrong"]) {
      for (const [method, path, body] of [...reads, ...writes()]) {
        const problem = await call(token, method, path, 401, body && { wrong: true });
        expect(problem).toMatchObject({ code: "unauthorized" });
      }
    }
    expect(await state()).toEqual(before);
  });
});

describe("what cannot be done is explained", () => {
  test("by field, if the body is wrong", async () => {
    const problemsOf = async (method: Method, path: string, body: unknown) =>
      (await call<{ errors: object[] }>(admin, method, path, 400, body)).errors;
    expect(
      await problemsOf("POST", "/sources", { ...newSource(city), name: "", url: "ftp://x", x: 1 }),
    ).toEqual([
      { field: "name", code: "invalid-value" },
      { field: "url", code: "invalid-value" },
      { field: "x", code: "unknown-field" },
    ]);
    expect(await problemsOf("POST", "/units", { slug: "a" })).toEqual([
      { field: "name", code: "missing" },
    ]);
    expect(
      await problemsOf("POST", "/units", {
        name: "x",
        slug: "x",
        coordinates: { latitude: 91, longitude: 0 },
        mapUrl: "javascript:alert(1)",
      }),
    ).toMatchObject([{ field: "coordinates.latitude" }, { field: "mapUrl" }]);
    const filter = { unit: ["city"], color: ["red"] };
    expect(await problemsOf("POST", "/calendars", { ...newCalendar(city), filter })).toEqual([
      { field: "filter.unit.0", code: "invalid-value" },
      { field: "filter.color", code: "unknown-field" },
    ]);
    // The link of a calendar stays, and saying so is better than ignoring the wish.
    expect(await problemsOf("PATCH", `/calendars/${randomUUID()}`, { slug: "b" })).toEqual([
      { field: "slug", code: "unknown-field" },
    ]);
  });

  test("if it is no JSON, or too much of it", async () => {
    const send = (body: string, type = "application/json") =>
      app.request("/api/v1/units", {
        method: "POST",
        headers: { Authorization: `Bearer ${admin}`, "Content-Type": type },
        body,
      });
    for (const [response, status] of [
      [await send("{"), 400],
      [await send("name=x", "text/plain"), 415],
    ] as const) {
      expect(response.status).toBe(status);
      expect(await response.json()).toMatchObject({ code: "invalid-body" });
    }
    const large = await send(JSON.stringify({ name: "x".repeat(300_000) }));
    expect(large.status).toBe(413);
  });

  test("with a stable code, if it does not fit what is there", async () => {
    const input = newCalendar(city);
    await call(admin, "POST", "/calendars", 201, input);
    const codeOf = async (status: number, method: Method, path: string, body?: unknown) =>
      (await call<{ code: string }>(admin, method, path, status, body)).code;
    expect(await codeOf(409, "POST", "/calendars", input)).toBe("name-taken");
    expect(await codeOf(409, "POST", "/calendars", { ...input, slug: "events" })).toBe(
      "slug-reserved",
    );
    expect(await codeOf(409, "PATCH", `/units/${city}`, { parentId: music })).toBe("unit-cycle");
    expect(await codeOf(409, "DELETE", `/units/${city}`)).toBe("unit-in-use");
    const land = { kind: "country", name: "Codeland", parentId: null };
    const { id: country } = await call<{ id: string }>(admin, "POST", "/places", 201, land);
    const town = { kind: "city", name: "Codetown", parentId: country };
    await call(admin, "POST", "/places", 201, town);
    expect(await codeOf(409, "POST", "/places", town)).toBe("place-name-taken");
    expect(await codeOf(409, "DELETE", `/places/${country}`)).toBe("place-in-use");
    expect(await codeOf(409, "PATCH", `/places/${country}`, { kind: "room" })).toBe("place-misfit");
    const missing = randomUUID();
    expect(await codeOf(404, "PATCH", `/sources/${missing}`, { name: "x" })).toBe("not-found");
    expect(await codeOf(404, "POST", "/units", { name: "x", slug: "x", parentId: missing })).toBe(
      "not-found",
    );
  });

  test("if the worker cannot be reached", async () => {
    const { id } = await call(admin, "POST", "/sources", 201, newSource(city));
    queue.requestSync.mockRejectedValue(new JobQueueUnavailableError("down"));
    const problem = await call(admin, "POST", `/sources/${id}/sync`, 503, {});
    expect(problem).toMatchObject({ code: "worker-unavailable" });
  });

  test("if no login is set up", async () => {
    const response = await createApp(() => environment.database).request("/api/v1/sources");
    expect(response.status).toBe(503);
  });
});

describe("the built website", () => {
  const send = (method: Method, path: string, headers: Record<string, string>, body?: object) =>
    fetch(`${server.url}/api/v1${path}`, {
      method,
      headers: { "Content-Type": "application/json", ...headers },
      ...(body && { body: JSON.stringify(body) }),
    });

  test("takes all kinds of requests with a token", async () => {
    const headers = { Authorization: `Bearer ${admin}` };
    const created = await send("POST", "/units", headers, { name: "New", slug: slug() });
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };
    expect((await send("PATCH", `/units/${id}`, headers, { name: "Newer" })).status).toBe(200);
    expect((await send("DELETE", `/units/${id}`, headers)).status).toBe(204);
  });

  test("takes the login of a browser only from its own pages", async () => {
    const visitor = new Visitor(server.url);
    await visitor.logIn("admin");
    const { cookie } = visitor;
    expect((await send("GET", "/sources", { cookie })).status).toBe(200);

    const unit = () => ({ name: "New", slug: slug() });
    const origin = server.url;
    expect((await send("POST", "/units", { cookie, origin }, unit())).status).toBe(201);
    const others: Record<string, string>[] = [{}, { origin: "https://example.org" }];
    for (const foreign of others) {
      const response = await send("POST", "/units", { cookie, ...foreign }, unit());
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ code: "foreign-origin" });
    }
  });
});
