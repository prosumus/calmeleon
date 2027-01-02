import { randomUUID } from "node:crypto";

import { NO_FURTHER_FIELDS, type SourceEvent } from "@calmeleon/core";
import { openDatabase, type Database } from "@calmeleon/db";
import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";
import { updateAllOccurrences, updateOccurrences } from "@calmeleon/pipeline";
import { PgBoss } from "pg-boss";
import { pino } from "pino";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";

import { OCCURRENCE_QUEUE } from "../../src/occurrences/occurrence-jobs.ts";
import { startWorker } from "../../src/worker.ts";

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
beforeEach(() => server.execute(`DELETE FROM "Event"`));

const now = new Date("2027-03-24T12:00:00Z"); // The window ends on 24 September 2028.
const MONDAY = "2027-03-22T17:00:00Z"; // 18:00 in Berlin
const weekly = (rule = "FREQ=WEEKLY") => ({ rules: [rule], additional: [], excluded: [] });

interface NewEvent {
  startsAt?: string;
  recurrence?: object;
  /** ID of the series and original date. */
  replaces?: [string, string];
  days?: [string, string];
}

async function addEvent({ startsAt = MONDAY, recurrence, replaces, days }: NewEvent = {}) {
  const id = randomUUID();
  await server.execute(
    `INSERT INTO "Event" (id, title, categories, "startsAt", "endsAt", "timeZone", recurrence,
       "seriesId", "recurrenceId", "allDay", "startsOn", "endsOn", "createdAt", "updatedAt")
     VALUES ($1, 'Course', '{}', $2::timestamptz, $2::timestamptz + interval '1 hour',
       'Europe/Berlin', $3, $4, $5, $6, $7, $8, now(), now())`,
    [
      id,
      startsAt,
      recurrence ? JSON.stringify(recurrence) : null,
      ...(replaces ?? [null, null]),
      days !== undefined,
      ...(days ?? [null, null]),
    ],
  );
  return id;
}

async function addSourceEvent(time: SourceEvent["time"]) {
  const { id: ownerUnitId } = await database.orgUnits.create({
    slug: "unit",
    name: "Unit",
    parentId: null,
  });
  const source = await database.sources.create({
    slug: "feed",
    name: "Feed",
    url: "https://example.org/feed.ics",
    ownerUnitId,
    enabled: false,
  });
  const event: SourceEvent = {
    uid: "1",
    recurrenceId: null,
    title: "Course",
    description: null,
    location: null,
    organizer: null,
    contact: null,
    categories: [],
    url: null,
    status: "confirmed",
    visibility: "public",
    time,
    recurrence: null,
    ...NO_FURTHER_FIELDS,
    raw: "",
  };
  await database.sourceEvents.upsert({ sourceId: source.id, event, contentHash: "1" });
}

const update = (ids: string[], at = now) =>
  database.transaction((repositories) => updateOccurrences(repositories, ids, at));
const stored = (id: string) => database.eventOccurrences.listByEvent(id);
const starts = async (id: string) =>
  (await stored(id)).map(({ startsAt }) => startsAt.toISOString().replace(".000", ""));

test("a changed series gets new occurrences and keeps those that are still right", async () => {
  const id = await addEvent({ recurrence: weekly("FREQ=WEEKLY;COUNT=3") });
  await update([id]);
  const before = await stored(id);
  expect(await starts(id)).toEqual([MONDAY, "2027-03-29T16:00:00Z", "2027-04-05T16:00:00Z"]);

  const changed = { ...weekly("FREQ=WEEKLY;COUNT=4"), excluded: ["2027-03-29T16:00:00Z"] };
  await server.execute(`UPDATE "Event" SET recurrence = $2 WHERE id = $1`, [
    id,
    JSON.stringify(changed),
  ]);
  await update([id]);
  expect(await starts(id)).toEqual([MONDAY, "2027-04-05T16:00:00Z", "2027-04-12T16:00:00Z"]);
  expect((await stored(id)).slice(0, 2)).toEqual([before[0], before[2]]);

  const unchanged = await stored(id);
  await update([id]);
  expect(await stored(id)).toEqual(unchanged);
});

test("a changed length reaches the occurrences", async () => {
  const id = await addEvent();
  await update([id]);
  await server.execute(
    `UPDATE "Event" SET "endsAt" = "startsAt" + interval '2 hours' WHERE id = $1`,
    [id],
  );
  await update([id]);

  expect(await stored(id)).toMatchObject([{ endsAt: new Date("2027-03-22T19:00:00Z") }]);
});

test("an all-day event has one occurrence with its days", async () => {
  const id = await addEvent({
    startsAt: "2027-06-17T22:00:00Z",
    days: ["2027-06-18", "2027-06-21"],
  });
  await update([id]);

  expect(await stored(id)).toMatchObject([
    {
      startsOn: "2027-06-18",
      endsOn: "2027-06-21",
      startsAt: new Date("2027-06-17T22:00:00Z"),
      endsAt: new Date("2027-06-20T22:00:00Z"),
    },
  ]);
});

test("a date moved across the end of the window appears once, also after the window moved", async () => {
  // Monday 25 September 2028 is beyond the window; it was moved to the Friday before it.
  const [monday, friday] = ["2028-09-25T16:00:00Z", "2028-09-22T16:00:00Z"];
  const series = await addEvent({ recurrence: weekly() });
  const moved = await addEvent({ startsAt: friday, replaces: [series, monday] });
  await updateAllOccurrences(database, now);
  expect(await starts(moved)).toEqual([friday]);
  expect((await starts(series)).at(-1)).toBe("2028-09-18T16:00:00Z");

  const later = new Date("2027-04-02T12:00:00Z"); // The window ends on 2 October.
  await updateAllOccurrences(database, later);
  expect(await starts(moved)).toEqual([friday]);
  expect((await starts(series)).at(-1)).toBe("2028-09-18T16:00:00Z");

  // Without the change the original date is back.
  await server.execute(`DELETE FROM "Event" WHERE id = $1`, [moved]);
  await update([series], later);
  expect((await starts(series)).at(-1)).toBe(monday);
});

test("a withdrawn event takes place at no time, and a series gets its date back", async () => {
  const series = await addEvent({ recurrence: weekly("FREQ=WEEKLY;COUNT=2") });
  const moved = await addEvent({
    startsAt: "2027-03-30T16:00:00Z",
    replaces: [series, "2027-03-29T16:00:00Z"],
  });
  await update([series, moved]);
  expect(await starts(series)).toEqual([MONDAY]);

  await server.execute(`UPDATE "Event" SET "withdrawnAt" = now() WHERE id = $1`, [moved]);
  await update([series, moved]);
  expect(await starts(moved)).toEqual([]);
  expect(await starts(series)).toEqual([MONDAY, "2027-03-29T16:00:00Z"]);
});

test("the window moves for all events, in steps", async () => {
  const ids = await Promise.all(
    Array.from({ length: 5 }, () => addEvent({ recurrence: weekly() })),
  );
  expect(await updateAllOccurrences(database, now, { batchSize: 2 })).toBe(5);
  const later = new Date("2027-07-24T12:00:00Z");
  expect(await updateAllOccurrences(database, later, { batchSize: 2 })).toBe(5);

  for (const id of ids) {
    const dates = await starts(id);
    expect(dates[0]).toBe("2027-04-26T16:00:00Z");
    expect(dates.at(-1)).toBe("2029-01-22T17:00:00Z");
  }
});

test("stops between two steps", async () => {
  await addEvent();

  await expect(
    updateAllOccurrences(database, now, { signal: AbortSignal.abort() }),
  ).rejects.toMatchObject({ name: "AbortError" });
});

test("the worker runs the update as a job, planned for every night", async () => {
  // The job uses the real clock, so the event has to be near it. It needs a source event, or the
  // worker would withdraw it.
  const day = Temporal.Now.plainDateISO().add({ days: 2 });
  await addSourceEvent({
    allDay: true,
    startsOn: day.toString(),
    endsOn: day.add({ days: 1 }).toString(),
  });
  const worker = await startWorker({
    databaseUrl: server.url,
    logger: pino({ level: "silent" }),
    pollingIntervalSeconds: 0.5,
  });
  const boss = new PgBoss(server.url);
  boss.on("error", () => undefined);
  await boss.start();
  try {
    expect(await boss.getSchedules(OCCURRENCE_QUEUE)).toMatchObject([{ cron: "15 0 * * *" }]);
    const hasOneOccurrence = async () => {
      const [event] = await database.events.listAll();
      expect(await stored(event!.id)).toHaveLength(1);
    };
    await vi.waitFor(hasOneOccurrence, { timeout: 15_000 }); // From publishing the event
    await server.execute(`DELETE FROM "EventOccurrence"`);
    await boss.send(OCCURRENCE_QUEUE);
    await vi.waitFor(hasOneOccurrence, { timeout: 15_000 });
  } finally {
    await boss.stop();
    await worker.stop();
  }
});
