import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { openDatabase, openJobQueue, queueSync, type Database } from "@calmeleon/db";
import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";
import { PgBoss } from "pg-boss";
import { pino } from "pino";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";

import { createFeedFetcher } from "../../src/feed/fetch-feed.ts";
import { startWorker, type WorkerOptions } from "../../src/worker.ts";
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
// Workers run every source they find, so each test starts with none.
beforeEach(async () => {
  for (const { id } of await database.sources.list()) await database.sources.delete(id);
});

const FEED = [
  "BEGIN:VCALENDAR",
  "BEGIN:VEVENT",
  "UID:1",
  "DTSTART:20990101T100000Z",
  "END:VEVENT",
  "END:VCALENDAR",
  "",
].join("\r\n");

async function createSources(origin: string, count: number) {
  const unit = await database.orgUnits.create({
    slug: `test-${randomUUID()}`,
    name: "Unit",
    parentId: null,
  });
  return Promise.all(
    Array.from({ length: count }, (_, index) =>
      database.sources.create({
        slug: `test-${randomUUID()}`,
        name: `Feed ${index}`,
        url: `${origin}/${index}`,
        ownerUnitId: unit.id,
      }),
    ),
  );
}

const start = (options: Partial<WorkerOptions> = {}, messages: string[] = []) =>
  startWorker({
    databaseUrl: server.url,
    logger: pino(
      {},
      { write: (line: string) => messages.push((JSON.parse(line) as { msg: string }).msg) },
    ),
    fetchFeed: createFeedFetcher({ allowedAddresses: ["127.0.0.1"] }),
    pollingIntervalSeconds: 0.5,
    ...options,
  });

const outcomes = async (sourceId: string) =>
  (await database.syncRuns.listBySource(sourceId)).map(({ outcome }) => outcome);

const waitFor = (check: () => Promise<void>) =>
  vi.waitFor(check, { timeout: 15_000, interval: 100 });

test("what two sources have in common is published once, and follows their changes", async () => {
  const { id: ruleSetId } = await database.ruleSets.createDraft({
    version: 1,
    duplicates: [{ name: "Same UID", require: { uid: "equal", start: "equal" }, verdict: "merge" }],
  });
  await database.ruleSets.activate(ruleSetId, new Date());
  let title = "Concert";
  await using web = await startFeedServer((_request, response) =>
    response.end(FEED.replace("UID:1", `UID:1\r\nSUMMARY:${title}`)),
  );
  const [source] = await createSources(web.origin, 2);
  const shown = async () =>
    (await database.events.listAll()).filter(({ withdrawnAt }) => !withdrawnAt);

  const worker = await start();
  const boss = new PgBoss(server.url);
  boss.on("error", () => undefined);
  await boss.start();
  try {
    await waitFor(async () => {
      const present = await database.sourceEvents.listPresent();
      expect(present).toHaveLength(2);
      const [event] = await shown();
      expect(present.map(({ eventId }) => eventId)).toEqual([event?.id, event?.id]);
    });
    const before = await shown();
    expect(before).toMatchObject([{ title: "Concert" }]);

    title = "Concert in the park";
    await database.sources.update(source!.id, { priority: 1 });
    await queueSync(boss, { sourceId: source!.id });
    await waitFor(async () =>
      expect(await shown()).toMatchObject([{ id: before[0]!.id, title: "Concert in the park" }]),
    );
  } finally {
    await boss.stop();
    await worker.stop();
  }
});

test("two workers run every source once, and never one twice at a time", async () => {
  const running = new Map<string, number>();
  let overlaps = 0;
  await using web = await startFeedServer((request, response) => {
    const path = request.url!;
    running.set(path, (running.get(path) ?? 0) + 1);
    if (running.get(path)! > 1) overlaps += 1;
    setTimeout(() => {
      running.set(path, running.get(path)! - 1);
      response.end(FEED);
    }, 300);
  });
  const sources = await createSources(web.origin, 6);
  const [paused] = await createSources(web.origin, 1);
  await database.sources.update(paused!.id, { enabled: false });

  const workers = await Promise.all([start(), start()]);
  const boss = new PgBoss(server.url);
  boss.on("error", () => undefined);
  await boss.start();
  try {
    await waitFor(async () => {
      for (const { id } of sources) expect(await outcomes(id)).toEqual(["succeeded"]);
    });

    // Asked for several times at once, a sync still runs once.
    const sourceId = sources[0]!.id;
    const queued = await Promise.all([1, 2, 3].map(() => queueSync(boss, { sourceId })));
    expect(queued.filter(Boolean)).toHaveLength(1);
    await waitFor(async () => expect(await outcomes(sourceId)).toEqual(["succeeded", "succeeded"]));

    expect(overlaps).toBe(0);
    expect(await outcomes(paused!.id)).toEqual([]);
  } finally {
    await boss.stop();
    await Promise.all(workers.map((worker) => worker.stop()));
  }
});

test("a job that was running at the shutdown is done after the restart", async () => {
  let answer = false;
  const requested = Promise.withResolvers<void>();
  await using web = await startFeedServer((_request, response) => {
    requested.resolve();
    if (answer) response.end(FEED);
  });
  const [source] = await createSources(web.origin, 1);

  const messages: string[] = [];
  const first = await start({}, messages);
  await requested.promise;
  await Promise.all([first.stop(), first.stop()]);
  expect(messages.filter((message) => message === "worker stopped")).toHaveLength(1);
  expect(await database.syncRuns.listBySource(source!.id)).toMatchObject([
    { outcome: "failed", error: expect.stringMatching(/^aborted: /) as unknown },
  ]);

  answer = true;
  const second = await start();
  try {
    await waitFor(async () => expect(await outcomes(source!.id)).toEqual(["succeeded", "failed"]));
  } finally {
    await second.stop();
  }
});

test("a confirmed removal passes through the queue", async () => {
  let body = FEED;
  await using web = await startFeedServer((_request, response) => void response.end(body));
  const [source] = await createSources(web.origin, 1);
  const sourceId = source!.id;
  const worker = await start();
  const boss = new PgBoss(server.url);
  boss.on("error", () => undefined);
  await boss.start();
  try {
    await waitFor(async () => expect(await outcomes(sourceId)).toEqual(["succeeded"]));
    body = "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n";
    await waitFor(async () => expect(await queueSync(boss, { sourceId })).toBe(true));
    await waitFor(async () => expect((await outcomes(sourceId))[0]).toBe("held"));
    await waitFor(async () =>
      expect(await queueSync(boss, { sourceId, acceptedRemovals: 1 })).toBe(true),
    );
    await waitFor(async () =>
      expect(await outcomes(sourceId)).toEqual(["succeeded", "held", "succeeded"]),
    );
  } finally {
    await boss.stop();
    await worker.stop();
  }
});

test("the website can have a link tried out, which stores nothing", async () => {
  await using web = await startFeedServer((request, response) => {
    if (request.url === "/feed.ics") response.end(FEED);
    else response.writeHead(404).end();
  });
  const worker = await start();
  const queue = openJobQueue({ url: server.url, onError: () => undefined });
  try {
    const timeZone = "Europe/Berlin";
    expect(await queue.testFeed({ url: `${web.origin}/feed.ics`, timeZone })).toEqual({
      ok: true,
      name: null,
      events: 1,
      skipped: 0,
      samples: [
        {
          title: null,
          time: {
            allDay: false,
            startsAt: "2099-01-01T10:00:00Z",
            endsAt: "2099-01-01T10:00:00Z",
            timeZone: "UTC",
          },
        },
      ],
    });
    expect(await queue.testFeed({ url: `${web.origin}/missing`, timeZone })).toEqual({
      ok: false,
      error: "http-status: The server answered with 404",
    });
    expect(await database.sources.list()).toEqual([]);
  } finally {
    await queue.close();
    await worker.stop();
  }
});

test("the website can have an address looked up, if the worker has a key", async () => {
  await using google = await startFeedServer((request, response) => {
    const query = new URL(request.url!, "http://localhost").searchParams;
    const status = query.get("key") === "key" ? "ZERO_RESULTS" : "REQUEST_DENIED";
    response.end(JSON.stringify({ status, results: [] }));
  });
  const geocoding = { keepCoordinates: false, endpoint: google.origin };
  const queue = openJobQueue({ url: server.url, onError: () => undefined });
  try {
    for (const [apiKey, answer] of [
      ["key", { ok: true, found: [] }],
      ["wrong", { ok: false, error: "refused: Google answered REQUEST_DENIED" }],
    ] as const) {
      const worker = await start({ geocoding: { ...geocoding, apiKey } });
      try {
        expect(await queue.lookUpAddress({ query: "Markt 1" })).toEqual(answer);
      } finally {
        await worker.stop();
      }
    }
  } finally {
    await queue.close();
  }
});

test("the worker looks up an unclear address of a feed once, and a place follows", async () => {
  const asked: string[] = [];
  await using google = await startFeedServer((request, response) => {
    asked.push(new URL(request.url!, "http://localhost").searchParams.get("address")!);
    const component = (type: string, long_name: string, short_name = long_name) => ({
      ...{ long_name, short_name },
      types: [type],
    });
    const found = {
      ...{ formatted_address: "Weg 4, 12345 Oldtown", place_id: "g" },
      address_components: [
        component("locality", "Oldtown"),
        component("country", "Deutschland", "DE"),
      ],
      geometry: { location: { lat: 50, lng: 11 } },
    };
    response.end(JSON.stringify({ status: "OK", results: [found] }));
  });
  await using web = await startFeedServer((_, response) => {
    const event = FEED.replace(
      "END:VEVENT",
      [
        "LOCATION:Library",
        "X-LOCATION-UID:p1",
        "X-LOCATION-ADDRESS:Weg 4\\, 12345 Oldtown",
        "END:VEVENT",
      ].join("\r\n"),
    );
    response.end(event);
  });
  await createSources(web.origin, 1);
  const worker = await start({
    geocoding: { apiKey: "key", keepCoordinates: false, endpoint: google.origin },
  });
  try {
    await waitFor(async () => {
      const names = (await database.places.list()).map(({ name }) => name);
      expect(names.toSorted()).toEqual(["Deutschland", "Library", "Oldtown"]);
    });
    expect(asked).toEqual(["Weg 4, 12345 Oldtown"]);
  } finally {
    await worker.stop();
  }
});

test("a worker without a database does not start", async () => {
  const unused = createServer().listen(0, "127.0.0.1");
  await once(unused, "listening");
  const { port } = unused.address() as AddressInfo;
  unused.close();
  await once(unused, "close");

  await expect(
    startWorker({
      databaseUrl: `postgresql://user:secret@127.0.0.1:${port}/none`,
      logger: pino({ level: "silent" }),
    }),
  ).rejects.toThrow();
});
