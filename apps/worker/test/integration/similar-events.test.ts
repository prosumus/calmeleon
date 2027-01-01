import { fileURLToPath } from "node:url";

import { openDatabase, openJobQueue, type Database } from "@calmeleon/db";
import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";
import { MODEL } from "@calmeleon/ml";
import { publishEvents } from "@calmeleon/pipeline";
import { pino } from "pino";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

import { updateSimilarEvents } from "../../src/embeddings/update-similar-events.ts";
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

// Dates are stored only for the near future.
const day = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10).replaceAll("-", "");

const feed = (titles: string[]) =>
  [
    "BEGIN:VCALENDAR",
    ...titles.flatMap((title, index) => [
      "BEGIN:VEVENT",
      `UID:${title}`,
      `SUMMARY:${title}`,
      // Each pair has an hour of its own.
      `DTSTART:${day}T1${index}0000Z`,
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
    "",
  ].join("\r\n");

const feeds: Record<string, string> = {
  "/city": feed([
    "Weihnachtskonzert des Stadtorchesters",
    "Lange Nacht der Museen",
    "Deutschkurs A1",
    "Yoga im Park",
  ]),
  "/region": feed([
    "Christmas concert of the city orchestra",
    "Museumsnacht",
    "Deutschkurs B1",
    "Sitzung des Haushaltsausschusses",
  ]),
};

/** The titles of the pairs that wait for an editor. */
async function possible() {
  const pairs = await database.possibleDuplicates.list();
  const events = await database.sourceEvents.listByIds(
    pairs.flatMap(({ firstId, secondId }) => [firstId, secondId]),
  );
  const titles = new Map(events.map(({ id, event }) => [id, event.title]));
  return pairs
    .map(({ firstId, secondId, reason }) => ({
      titles: [titles.get(firstId), titles.get(secondId)].toSorted(),
      reason,
    }))
    .toSorted((a, b) => (a.titles.join() < b.titles.join() ? -1 : 1));
}
const shown = async () =>
  (await database.events.listAll()).filter(({ withdrawnAt }) => !withdrawnAt).length;

test("paraphrased and translated titles reach review, and nothing is merged", async () => {
  const rules = await database.ruleSets.createDraft({
    version: 1,
    duplicates: [
      {
        name: "Similar title",
        require: { start: "equal", title: { similarity: 0.9, numbers: "equal" } },
        verdict: "merge",
      },
    ],
  });
  await database.ruleSets.activate(rules.id, new Date());
  await using web = await startFeedServer(({ url }, response) => response.end(feeds[url!]));
  const unit = await database.orgUnits.create({ slug: "unit", name: "Unit", parentId: null });
  for (const path of Object.keys(feeds)) {
    await database.sources.create({
      slug: path.slice(1),
      name: path,
      url: web.origin + path,
      ownerUnitId: unit.id,
    });
  }

  const queue = openJobQueue({
    url: server.url,
    onError: (error) => {
      throw error;
    },
  });
  const messages: string[] = [];
  const count = (message: string) => messages.filter((other) => other === message).length;
  const worker = await startWorker({
    databaseUrl: server.url,
    logger: pino(
      {},
      { write: (line: string) => messages.push((JSON.parse(line) as { msg: string }).msg) },
    ),
    fetchFeed: createFeedFetcher({ allowedAddresses: ["127.0.0.1"] }),
    model: { directory, entry },
    pollingIntervalSeconds: 0.5,
  });
  try {
    await vi.waitFor(
      async () => {
        expect(await possible()).toEqual([
          {
            titles: [
              "Christmas concert of the city orchestra",
              "Weihnachtskonzert des Stadtorchesters",
            ],
            reason: "meaning",
          },
          { titles: ["Lange Nacht der Museen", "Museumsnacht"], reason: "meaning" },
        ]);
      },
      { timeout: 30_000, interval: 200 },
    );
    // Another look at the same vectors finds nothing new, so it does not go in circles.
    const runs = count("similar events updated");
    const looks = count("vectors updated");
    await queue.requestSuggestions();
    await vi.waitFor(() => expect(count("vectors updated")).toBeGreaterThan(looks), 10_000);
    expect(count("similar events updated")).toBe(runs);
  } finally {
    await queue.close();
    await worker.stop();
  }
  expect(await shown()).toBe(8);
}, 60_000);

const now = new Date();
const update = (done = new Map<string, string>()) =>
  updateSimilarEvents(database, MODEL.id, now, { signal: new AbortController().signal, done });

test("the same data is not compared again", async () => {
  const done = new Map<string, string>();
  expect(await update(done)).toMatchObject({ kind: "duplicate", changed: false });
  expect(await update(done)).toBeNull();
});

test("a decision ends the review, is counted and can be undone", async () => {
  const [pair] = await database.possibleDuplicates.list();
  const sourceEventIds: [string, string] = [pair!.firstId, pair!.secondId];
  const { reason } = pair!;
  await database.matchDecisions.decide({
    sourceEventIds,
    verdict: "same",
    reason,
    decidedById: null,
  });
  await publishEvents(database, now);
  expect(await possible()).toHaveLength(1);
  expect(await shown()).toBe(7);
  expect(await database.matchDecisions.countByReason("meaning")).toEqual({ same: 1, different: 0 });

  await database.matchDecisions.withdraw(sourceEventIds);
  await publishEvents(database, now);
  await update();
  await publishEvents(database, now);
  expect(await possible()).toHaveLength(2);
  expect(await shown()).toBe(8);
});

test("switched off, the pairs leave the list", async () => {
  await database.suggestionSettings.setLimits("duplicate", { isEnabled: false });
  await publishEvents(database, now);
  expect(await possible()).toEqual([]);

  expect(await update()).toEqual({ kind: "duplicate", pairs: 0, changed: true });
  expect(await update()).toBeNull();
  await database.suggestionSettings.setLimits("duplicate", { isEnabled: true });
  expect(await update()).toMatchObject({ changed: true });
  await publishEvents(database, now);
  expect(await possible()).toHaveLength(2);
});
