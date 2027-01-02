import { randomUUID } from "node:crypto";
import type { RequestListener } from "node:http";

import { openDatabase, type Database } from "@calmeleon/db";
import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";
import { pino } from "pino";
import { afterAll, beforeAll, expect, test } from "vitest";

import { createFeedFetcher, type FetchFeed } from "../../src/feed/fetch-feed.ts";
import { createSourceSync } from "../../src/sync/sync-source.ts";
import { startFeedServer } from "../feed-server.ts";

let server: TestDatabase;
let database: Database;

beforeAll(async () => {
  server = await startTestDatabase();
  database = openDatabase({ url: server.url });
});
afterAll(async () => {
  await database?.close();
  await server?.stop();
});

const now = new Date("2027-03-01T12:00:00Z");
const TOKEN = "private-token";

const calendar = (...events: string[]) =>
  ["BEGIN:VCALENDAR", "VERSION:2.0", ...events, "END:VCALENDAR", ""].join("\r\n");
const event = (uid: string, title = uid, day = "20270401") =>
  [
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTART;VALUE=DATE:${day}`,
    `SUMMARY:${title}`,
    "END:VEVENT",
  ].join("\r\n");

/** A source whose server sends `feed.body`, or whatever `feed.answer` does. */
async function setUp(body: string) {
  const feed: { body: string; answer: RequestListener } = {
    body,
    answer: (_request, response) => void response.end(feed.body),
  };
  const web = await startFeedServer((request, response) => feed.answer(request, response));
  const unit = await database.orgUnits.create({
    slug: `test-${randomUUID()}`,
    name: "Unit",
    parentId: null,
  });
  const source = await database.sources.create({
    slug: `test-${randomUUID()}`,
    name: "Feed",
    url: `${web.origin}/${TOKEN}.ics`,
    ownerUnitId: unit.id,
  });

  const logs: string[] = [];
  const createSync = (
    fetchFeed: FetchFeed = createFeedFetcher({ allowedAddresses: ["127.0.0.1"] }),
  ) =>
    createSourceSync({
      database,
      fetchFeed,
      logger: pino({}, { write: (line: string) => logs.push(line) }),
      now: () => now,
    });
  return {
    source,
    feed,
    logs,
    createSync,
    sync: (options?: Parameters<ReturnType<typeof createSync>>[1]) =>
      createSync()(source.id, options),
    stored: () => database.sourceEvents.listBySource(source.id),
    titles: async () =>
      (await database.sourceEvents.listBySource(source.id))
        .filter(({ removedAt }) => !removedAt)
        .map(({ event: { title } }) => title),
    [Symbol.asyncDispose]: () => web[Symbol.asyncDispose](),
  };
}

test("stores a feed, and repeating the run changes nothing", async () => {
  await using t = await setUp(calendar(event("a"), event("b")));

  expect(await t.sync()).toMatchObject({
    outcome: "succeeded",
    startedAt: now,
    finishedAt: now,
    received: 2,
    added: 2,
    error: null,
  });
  const first = await t.stored();
  expect(first).toHaveLength(2);

  expect(await t.sync()).toMatchObject({
    outcome: "succeeded",
    received: 2,
    added: 0,
    changed: 0,
    removed: 0,
  });
  expect(await t.stored()).toEqual(first);
  expect(await database.syncRuns.listBySource(t.source.id)).toHaveLength(2);
});

test("stores changes and removals, and brings back what returns", async () => {
  await using t = await setUp(calendar(event("a"), event("b"), event("c")));
  await t.sync();

  t.feed.body = calendar(event("a", "changed"), event("c"));
  expect(await t.sync()).toMatchObject({ outcome: "succeeded", added: 0, changed: 1, removed: 1 });
  expect(await t.titles()).toEqual(["changed", "c"]);
  expect((await t.stored()).map(({ removedAt }) => removedAt)).toEqual([null, now, null]);

  t.feed.body = calendar(event("a", "changed"), event("b"), event("c"));
  expect(await t.sync()).toMatchObject({ added: 1, changed: 0, removed: 0 });
  expect(await t.titles()).toEqual(["changed", "b", "c"]);
});

test("keeps past events that the feed no longer has", async () => {
  await using t = await setUp(calendar(event("old", "old", "20270201"), event("new")));
  await t.sync();

  t.feed.body = calendar(event("new"));
  expect(await t.sync()).toMatchObject({ outcome: "succeeded", removed: 0 });
  expect(await t.titles()).toEqual(["new", "old"]);
});

test("keeps an event that became unreadable, and counts it", async () => {
  await using t = await setUp(calendar(event("a"), event("b"), event("c")));
  await t.sync();

  t.feed.body = calendar(event("a"), event("b", "b", "20271399"), event("c"));
  expect(await t.sync()).toMatchObject({
    outcome: "succeeded",
    received: 2,
    skipped: 1,
    removed: 0,
  });
  expect(await t.titles()).toEqual(["a", "b", "c"]);
});

test("holds an empty feed until an editor confirms", async () => {
  await using t = await setUp(calendar(event("a"), event("b")));
  await t.sync();

  t.feed.body = calendar();
  expect(await t.sync()).toMatchObject({ outcome: "held", received: 0, removed: 2 });
  expect(await t.titles()).toEqual(["a", "b"]);

  expect(await t.sync({ acceptedRemovals: 2 })).toMatchObject({ outcome: "succeeded", removed: 2 });
  expect(await t.titles()).toEqual([]);
});

test("stores nothing of a held run, and does not remember its version", async () => {
  await using t = await setUp("");
  const tags: unknown[] = [];
  t.feed.answer = (request, response) => {
    tags.push(request.headers["if-none-match"]);
    response.setHeader("etag", `"${t.feed.body.length}"`);
    response.end(t.feed.body);
  };
  t.feed.body = calendar(event("a"), event("b"), event("c"));
  await t.sync();
  const etag = (await database.sources.get(t.source.id))?.etag;
  expect(etag).toBeTruthy();

  t.feed.body = calendar(event("a", "changed"), event("new"));
  expect(await t.sync()).toMatchObject({ outcome: "held", added: 1, changed: 1, removed: 2 });
  expect(await t.titles()).toEqual(["a", "b", "c"]);
  await t.sync();
  expect(tags).toEqual([undefined, etag, etag]);
});

test("logs an unchanged file, and reads it again after the time zone or the reader was changed", async () => {
  await using t = await setUp(calendar(event("a")));
  t.feed.answer = (request, response) => {
    response.setHeader("etag", '"1"');
    if (request.headers["if-none-match"] === '"1"') response.writeHead(304).end();
    else response.end(t.feed.body);
  };
  await t.sync();

  expect(await t.sync()).toMatchObject({ outcome: "unchanged", finishedAt: now, received: 0 });
  await database.sources.update(t.source.id, { name: "Renamed" });
  expect(await t.sync()).toMatchObject({ outcome: "unchanged" });
  await database.sources.update(t.source.id, { timeZone: "Europe/London" });
  expect(await t.sync()).toMatchObject({ outcome: "succeeded", received: 1 });
  expect(await t.sync()).toMatchObject({ outcome: "unchanged" });
  await database.sources.update(t.source.id, { readerVersion: 1 });
  expect(await t.sync()).toMatchObject({ outcome: "succeeded", received: 1 });
  expect(await t.sync()).toMatchObject({ outcome: "unchanged" });
});

test("does not remember the version of a link that was replaced during the download", async () => {
  await using t = await setUp("");
  const sync = t.createSync(async () => {
    await database.sources.update(t.source.id, { url: "https://example.org/other.ics" });
    return { status: "downloaded", text: calendar(event("a")), etag: '"1"', lastModified: null };
  });

  expect(await sync(t.source.id)).toMatchObject({ outcome: "succeeded" });
  expect(await database.sources.get(t.source.id)).toMatchObject({ etag: null });
});

test.each<[string, RequestListener, string]>([
  ["a server error", (_, response) => void response.writeHead(500).end(), "http-status"],
  ["a web page", (_, response) => void response.end("<html>"), "not-a-calendar"],
  ["a truncated file", (_, response) => void response.end("BEGIN:VCALENDAR\r\n"), "truncated"],
])("changes nothing after %s", async (_name, answer, code) => {
  await using t = await setUp(calendar(event("a")));
  await t.sync();
  const before = await t.stored();

  t.feed.answer = answer;
  const run = await t.sync();
  expect(run).toMatchObject({ outcome: "failed", finishedAt: now, received: 0 });
  expect(run?.error).toMatch(new RegExp(`^${code}: `));
  expect(await t.stored()).toEqual(before);
  expect(run?.error + t.logs.join()).not.toContain(TOKEN);
});

test("logs an unexpected error without its text", async () => {
  await using t = await setUp("");
  const sync = t.createSync(() => Promise.reject(new Error("secret")));

  expect(await sync(t.source.id)).toMatchObject({
    outcome: "failed",
    error: "internal-error: The sync failed unexpectedly",
  });
});

test("ignores a source that does not exist or is deleted during the download", async () => {
  await using t = await setUp("");
  const sync = t.createSync(async () => {
    await database.sources.delete(t.source.id);
    return { status: "downloaded", text: calendar(event("a")), etag: null, lastModified: null };
  });

  expect(await sync(t.source.id)).toBeNull();
  expect(await sync(t.source.id)).toBeNull();
});
