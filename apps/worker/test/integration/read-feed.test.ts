import { readFile } from "node:fs/promises";

import { parseFeed } from "@calmeleon/core";
import { expect, test } from "vitest";

import { createFeedFetcher } from "../../src/feed/fetch-feed.ts";
import { startFeedServer } from "../feed-server.ts";

const fetchFeed = createFeedFetcher({ allowedAddresses: ["127.0.0.1"] });
const readFixture = (name: string) =>
  readFile(new URL(`../../../../packages/core/test/fixtures/${name}`, import.meta.url));

/** Serves the bytes and returns what fetcher and parser make of them. */
async function readFeed(body: Uint8Array, contentType = "text/calendar") {
  await using server = await startFeedServer((_request, response) => {
    response.writeHead(200, { "content-type": contentType }).end(body);
  });
  const download = await fetchFeed(server.origin);
  if (download.status !== "downloaded") throw new Error("The feed was not downloaded");
  return parseFeed(download.text);
}

test("reads a simple calendar", async () => {
  const { name, events, problems } = await readFeed(await readFixture("simple.ics"));

  expect(name).toBe("Stadtbücherei");
  expect(problems).toEqual([]);
  expect(events).toMatchObject([
    { uid: "lesung-1@example.org", title: "Lesung für Kinder", location: "Großer Saal" },
  ]);
});

test("reads the same from a file in an older encoding", async () => {
  const utf8 = await readFixture("simple.ics");
  const latin1 = Buffer.from(utf8.toString("utf8"), "latin1");

  expect(await readFeed(latin1)).toEqual(await readFeed(utf8));
});

test("reads time zones, a series with exceptions and the events around a faulty one", async () => {
  const { events, problems } = await readFeed(await readFixture("mixed.ics"));

  expect(
    events.map(({ uid, recurrenceId, time, recurrence }) => ({
      uid,
      recurrenceId,
      start: time.allDay ? time.startsOn : time.startsAt,
      recurrence,
    })),
  ).toEqual([
    {
      uid: "kurs@example.org",
      recurrenceId: null,
      start: "2027-03-22T17:00:00Z",
      recurrence: {
        rules: ["FREQ=WEEKLY;COUNT=6"],
        additional: [],
        excluded: ["2027-04-05T16:00:00Z"],
      },
    },
    {
      uid: "kurs@example.org",
      recurrenceId: "2027-04-12T16:00:00Z",
      start: "2027-04-13T16:00:00Z",
      recurrence: null,
    },
    { uid: "stadtfest@example.org", recurrenceId: null, start: "2027-06-18", recurrence: null },
    {
      uid: "ohne-zone@example.org",
      recurrenceId: null,
      start: "2027-07-01T16:00:00Z",
      recurrence: null,
    },
  ]);
  expect(problems).toEqual([
    { code: "invalid-event", position: 4, uid: "kaputt@example.org", skipped: true },
  ]);
  expect(JSON.stringify(events)).not.toContain("teilnehmer@example.org");
});

test("refuses a truncated file", async () => {
  const body = await readFixture("mixed.ics");

  await expect(readFeed(body.subarray(0, body.length / 2))).rejects.toMatchObject({
    name: "FeedFormatError",
    code: "truncated",
  });
});
