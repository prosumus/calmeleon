import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import { openDatabase, type Database, type PublishedEventInput } from "@calmeleon/db";
import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";
import { MODEL } from "@calmeleon/ml";
import { pino } from "pino";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

import { startEmbedProcess } from "../../src/embeddings/embed-process.ts";
import { updateEmbeddings } from "../../src/embeddings/update-embeddings.ts";
import { createFeedFetcher } from "../../src/feed/fetch-feed.ts";
import { startWorker } from "../../src/worker.ts";
import { startFeedServer } from "../feed-server.ts";

const entry = new URL("../../src/embed.ts", import.meta.url);
// `pnpm model:fetch` downloads it.
const directory = fileURLToPath(new URL("../../../../packages/ml/model/", import.meta.url));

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

describe("with a fake model", () => {
  const MODEL_ID = "fake";

  async function addEvent(changes: Partial<PublishedEventInput> = {}): Promise<string> {
    const id = randomUUID();
    const time = new Date("2027-03-01T18:00:00Z");
    const columns = { id, title: "Concert", startsAt: time, endsAt: time, ...changes };
    const names = Object.keys(columns);
    await server.execute(
      `INSERT INTO "Event" (${names.map((name) => `"${name}"`).join()}, categories, "timeZone",
         "createdAt", "updatedAt")
       VALUES (${names.map((_, index) => `$${index + 1}`).join()}, '{}', 'UTC', now(), now())`,
      Object.values(columns),
    );
    return id;
  }

  /** The texts that reached the model. */
  let read: string[];
  const fake = (texts: string[]) => texts.map(({ length }) => Float32Array.of(length));
  const update = (model = fake) =>
    updateEmbeddings(database, MODEL_ID, () => ({
      embed: (texts) => {
        read.push(...texts);
        return Promise.resolve(model(texts));
      },
      [Symbol.asyncDispose]: () => Promise.resolve(),
    }));
  const vectors = async () =>
    new Map(
      (await database.eventEmbeddings.list(MODEL_ID)).map(({ eventId, vector }) => [
        eventId,
        vector,
      ]),
    );

  // The model reads everything that is published, so each test starts with nothing.
  beforeEach(async () => {
    const events = await database.events.listAll();
    await database.events.withdraw(
      events.map(({ id }) => id),
      new Date(),
    );
    await update();
    read = [];
    expect(await vectors()).toEqual(new Map());
  });

  test("only what is published and open to everybody reaches the model", async () => {
    const seriesId = await addEvent({ title: "Choir" });
    await addEvent({ title: "Moved", seriesId, recurrenceId: "2027-03-08" });
    await addEvent({ title: "Private", visibility: "private" });
    await addEvent({ title: "Confidential", visibility: "confidential" });
    await addEvent({ title: "Withdrawn", withdrawnAt: new Date() });

    expect(await update()).toEqual({ texts: 1, events: 1, removed: 0 });
    expect(read).toEqual(["Choir"]);
    expect(await vectors()).toEqual(new Map([[seriesId, Float32Array.of(5)]]));
  });

  test("a vector is computed again only when the text changes", async () => {
    const [first, second] = [await addEvent(), await addEvent({ title: "Yoga" })];
    await update();
    read = [];

    await database.events.update(first, { url: "https://example.org/" });
    expect(await update()).toEqual({ texts: 0, events: 0, removed: 0 });
    await database.events.update(first, { location: "Park" });
    expect(await update()).toEqual({ texts: 1, events: 1, removed: 0 });
    expect(read).toEqual(["Concert. Park"]);
    expect(await vectors()).toEqual(
      new Map([
        [first, Float32Array.of("Concert. Park".length)],
        [second, Float32Array.of(4)],
      ]),
    );
  });

  test("a hidden event loses its vector, even if the model fails", async () => {
    const [hidden, kept] = [await addEvent(), await addEvent({ title: "Yoga" })];
    await update();
    await database.events.update(hidden, { visibility: "private" });
    await addEvent({ title: "New" });

    await expect(
      update(() => {
        throw new Error("broken");
      }),
    ).rejects.toThrow("broken");
    expect([...(await vectors()).keys()]).toEqual([kept]);
  });

  test("the vectors of another model are deleted", async () => {
    const eventId = await addEvent();
    await database.eventEmbeddings.save("older", [
      { eventId, textHash: "1", vector: Float32Array.of(1) },
    ]);
    await update();

    expect(await database.eventEmbeddings.list("older")).toEqual([]);
    expect([...(await vectors()).keys()]).toEqual([eventId]);
  });

  test("an event that is gone when its vector arrives is left out", async () => {
    const eventId = await addEvent();
    const row = { textHash: "1", vector: Float32Array.of(1) };
    await database.eventEmbeddings.save(MODEL_ID, [
      { ...row, eventId: randomUUID() },
      { ...row, eventId },
    ]);
    await database.eventEmbeddings.save(MODEL_ID, [{ ...row, eventId: randomUUID() }]);

    expect([...(await vectors()).keys()]).toEqual([eventId]);
  });
});

describe("the process", () => {
  const start = (options: Partial<Parameters<typeof startEmbedProcess>[0]> = {}) =>
    startEmbedProcess({
      entry,
      modelDirectory: directory,
      signal: new AbortController().signal,
      ...options,
    });

  test.each(["../../src/embed.ts", "../../dist/embed.js"])(
    "%s answers lists of texts",
    async (path) => {
      await using model = start({ entry: new URL(path, import.meta.url) });
      const [first, second] = await model.embed(["Concert", "Yoga"]);

      expect(await model.embed(["Concert"])).toEqual([first]);
      expect(second).toHaveLength(first!.length);
    },
  );

  test("reports a model that cannot be loaded", async () => {
    await using model = start({ modelDirectory: "/nowhere" });
    await expect(model.embed(["Concert"])).rejects.toThrow("model.onnx is missing");
  });

  test("ends with the signal", async () => {
    const stop = new AbortController();
    await using model = start({ signal: stop.signal });
    const answer = model.embed(["Concert"]);
    stop.abort();

    await expect(answer).rejects.toThrow("ended with SIGKILL");
    expect(() => start({ signal: stop.signal })).toThrow();
  });

  test("may crash without harm, and sees no password", async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://user:secret@example.org/db");
    try {
      await using model = start({
        entry: new URL("../support/crashing-model.ts", import.meta.url),
      });
      await expect(model.embed(["Concert"])).rejects.toThrow("ended with 7");
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("the worker", () => {
  async function syncWith(
    modelDirectory: string,
    title: string,
    check: (messages: string[]) => Promise<void>,
  ) {
    const feed = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "UID:1",
      `SUMMARY:${title}`,
      "DTSTART:20990101T100000Z",
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ].join("\r\n");
    await using web = await startFeedServer((_request, response) => response.end(feed));
    const { id: ownerUnitId } = await database.orgUnits.create({
      slug: `test-${randomUUID()}`,
      name: "Unit",
      parentId: null,
    });
    const source = await database.sources.create({
      slug: `test-${randomUUID()}`,
      name: "Feed",
      url: web.origin,
      ownerUnitId,
    });
    const messages: string[] = [];
    const worker = await startWorker({
      databaseUrl: server.url,
      logger: pino(
        {},
        { write: (line: string) => messages.push((JSON.parse(line) as { msg: string }).msg) },
      ),
      fetchFeed: createFeedFetcher({ allowedAddresses: ["127.0.0.1"] }),
      model: { directory: modelDirectory, entry },
      pollingIntervalSeconds: 0.5,
    });
    try {
      await vi.waitFor(() => check(messages), { timeout: 20_000, interval: 200 });
    } finally {
      await worker.stop();
    }
    expect(await database.syncRuns.listBySource(source.id)).toMatchObject([
      { outcome: "succeeded" },
    ]);
  }
  const published = async (title: string) =>
    (await database.events.listAll()).filter((event) => event.title === title);

  test("computes vectors after a sync", async () => {
    await syncWith(directory, "Opera", async () => {
      const [event] = await published("Opera");
      expect(event).toBeDefined();
      const vectors = await database.eventEmbeddings.list(MODEL.id);
      expect(vectors.map(({ eventId }) => eventId)).toContain(event!.id);
    });
  });

  test("synchronises and publishes although the model is broken", async () => {
    await syncWith("/nowhere", "Ballet", async (messages) => {
      expect(messages).toContain("language model failed");
      expect(await published("Ballet")).toHaveLength(1);
    });
  });
});
