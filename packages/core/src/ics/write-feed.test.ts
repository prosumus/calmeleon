import * as fc from "fast-check";
import { describe, expect, test } from "vitest";

import type { SourceEvent } from "../events/source-event.ts";
import { expandSeries } from "../series/expand-series.ts";
import { parseFeed } from "./parse-feed.ts";
import { writeFeed, type FeedEvent, type FeedSeries } from "./write-feed.ts";

const timed = {
  allDay: false,
  startsAt: "2027-03-01T17:00:00Z",
  endsAt: "2027-03-01T19:00:00Z",
  timeZone: "Europe/Berlin",
} as const;
const days = { allDay: true, startsOn: "2027-03-01", endsOn: "2027-03-03" } as const;

const feedEvent = (changes: Partial<FeedEvent> = {}): FeedEvent => ({
  uid: "b2c7",
  recurrenceId: null,
  title: "Concert",
  description: null,
  location: null,
  position: null,
  mapUrl: null,
  url: null,
  organizerName: null,
  categories: [],
  unit: null,
  status: "confirmed",
  time: timed,
  recurrence: null,
  changedAt: "2027-01-01T12:00:00Z",
  ...changes,
});
const single = (changes?: Partial<FeedEvent>): FeedSeries => ({
  event: feedEvent(changes),
  changes: [],
  hidden: [],
});
const byteLength = (text: string) => encodeURIComponent(text).replace(/%../g, "x").length;
const unfold = (text: string) => text.replace(/\r\n[ \t]/g, "");
const linesOf = (...series: FeedSeries[]) => unfold(writeFeed("Test", series)).split("\r\n");

/** Reads the written feed again. Nothing in it may be a problem for the reader. */
function readBack(...series: FeedSeries[]): SourceEvent[] {
  const { events, problems } = parseFeed(writeFeed("Test", series));
  expect(problems.filter(({ code }) => code !== "unknown-time-zone")).toEqual([]);
  return events;
}
const readOne = (changes?: Partial<FeedEvent>) => readBack(single(changes))[0]!;

test("a feed is read back with everything that was written", () => {
  const event = feedEvent({
    title: 'Übung; laut, mit \\ und "\u{1F3B5}"',
    description: `Line 1\nLine 2\n${"ä, long; ".repeat(40)}end`,
    location: "Hall: 3, left",
    url: "https://example.org/a?b=c;d,e",
    organizerName: 'Choir "North", City; Band: 1',
    categories: ["Jazz, Blues", "Kinder"],
    unit: "example-org/music",
    status: "tentative",
  });
  const text = writeFeed("City, culture; more", [{ event, changes: [], hidden: [] }]);

  expect(text.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
  expect(text.endsWith("END:VCALENDAR\r\n")).toBe(true);
  for (const line of text.split("\r\n")) expect(byteLength(line)).toBeLessThanOrEqual(75);

  const feed = parseFeed(text);
  expect(feed).toMatchObject({ name: "City, culture; more", problems: [] });
  expect(feed.events).toMatchObject([
    {
      uid: event.uid,
      title: event.title,
      description: event.description,
      location: event.location,
      url: event.url,
      organizer: { name: "Choir  North , City; Band: 1", address: null },
      categories: ["Jazz, Blues", "Kinder", "example-org/music"],
      status: "tentative",
      visibility: "public",
      time: timed,
    },
  ]);
});

test("a place has its coordinates and a link to the map", () => {
  const mapUrl = "https://www.google.com/maps/search/?api=1&query=50.5%2C-11";
  const changes = {
    location: "Town hall, Market 1; Oldtown",
    position: { latitude: 50.5, longitude: -11 },
    mapUrl,
  };
  const lines = linesOf(single(changes));
  expect(lines).toContain("GEO:50.5;-11");
  expect(lines).toContain(`LOCATION;ALTREP="${mapUrl}":Town hall\\, Market 1\\; Oldtown`);
  expect(readOne(changes)).toMatchObject({ location: changes.location, description: mapUrl });
  expect(readOne({ ...changes, description: "Free" }).description).toBe(`Free\n\n${mapUrl}`);
});

test("any text survives", async () => {
  const text = fc.string({ unit: "binary" }).map((value) =>
    // What the writer removes, and what the reader trims
    value.replace(/\p{Cc}|\p{Cs}|\uFEFF/gu, "").trim(),
  );
  await fc.assert(
    fc.property(text.filter(Boolean), text.filter(Boolean), (title, category) => {
      const event = readOne({ title, categories: [category] });
      expect([event.title, event.categories]).toEqual([title, [category]]);
    }),
  );
});

test("line breaks and control characters cannot add lines of their own", () => {
  const evil = "a\r\nEND:VEVENT\rBEGIN:VEVENT\u0000\u000b";
  const lines = linesOf(single({ title: evil, categories: [evil], organizerName: evil }));
  expect(lines.filter((line) => line === "END:VEVENT")).toHaveLength(1);
  expect(readOne({ title: evil }).title).toBe("a\nEND:VEVENT\nBEGIN:VEVENT");
});

test("the unit has its own field and is also a category", () => {
  const lines = linesOf(single({ unit: "example-org/music" }));
  expect(lines).toContain("X-CALMELEON-UNIT:example-org/music");
  expect(lines).toContain("CATEGORIES:example-org/music");
});

test("missing fields are left out, and cancelled events say so", () => {
  const lines = linesOf(single({ title: null, status: "cancelled" }));
  expect(lines).toContain("STATUS:CANCELLED");
  expect(lines.join("\n")).not.toMatch(
    /^(SUMMARY|DESCRIPTION|LOCATION|URL|ORGANIZER|CATEGORIES|X-CALMELEON-UNIT)|null/m,
  );
});

describe("times", () => {
  test.each([
    ["with an end", timed],
    ["without a duration", { ...timed, endsAt: timed.startsAt }],
    ["in UTC", { ...timed, timeZone: "UTC" }],
    ["in another zone", { ...timed, timeZone: "America/New_York" }],
    ["with a fixed offset", { ...timed, timeZone: "-03:30" }],
    ["of whole days", days],
  ])("%s are kept", (_name, time) => {
    expect(readOne({ time }).time).toEqual(time);
  });

  test("come with the definition of each zone, once and before the events", () => {
    const zone = (timeZone: string) => single({ time: { ...timed, timeZone } });
    const lines = linesOf(
      zone("Europe/Berlin"),
      zone("Europe/Berlin"),
      zone("Asia/Calcutta"),
      zone("Asia/Kolkata"),
      zone("UTC"),
    );
    expect(lines.filter((line) => line.startsWith("TZID:"))).toEqual([
      "TZID:Europe/Berlin",
      "TZID:Asia/Kolkata",
    ]);
    expect(lines.lastIndexOf("END:VTIMEZONE")).toBeLessThan(lines.indexOf("BEGIN:VEVENT"));
    expect(lines).toContain("DTSTART;TZID=Europe/Berlin:20270301T180000");
    expect(lines).toContain("DTSTART:20270301T170000Z");
  });

  test("in a zone without a definition are written in UTC", () => {
    const time = { ...timed, timeZone: "Etc/Unknown" };
    expect(linesOf(single({ time }))).toContain("DTSTART:20270301T170000Z");
  });
});

describe("series", () => {
  const year = { from: "2027-01-01T00:00:00Z", to: "2028-01-01T00:00:00Z" };
  const rules = ["FREQ=WEEKLY;COUNT=6"];

  test.each<[string, Partial<FeedEvent>]>([
    ["across a clock change", { recurrence: { rules, additional: [], excluded: [] } }],
    [
      "with additional and left out dates",
      {
        recurrence: {
          rules,
          additional: ["2027-06-01T10:00:00Z"],
          excluded: ["2027-03-08T17:00:00Z", "2027-04-05T16:00:00Z"],
        },
      },
    ],
    [
      "that leave out a day",
      { recurrence: { rules, additional: ["2027-03-08T09:00:00Z"], excluded: ["2027-03-08"] } },
    ],
    [
      "with an end in local time",
      { recurrence: { rules: ["FREQ=DAILY;UNTIL=20270303T180000"], additional: [], excluded: [] } },
    ],
    [
      "of whole days with an end as a time",
      {
        time: days,
        recurrence: {
          rules: ["FREQ=WEEKLY;UNTIL=20270315T000000Z"],
          additional: ["2027-05-01"],
          excluded: ["2027-03-08"],
        },
      },
    ],
    [
      "with a fixed offset",
      {
        time: {
          ...timed,
          startsAt: "2027-03-01T23:00:00Z",
          endsAt: "2027-03-01T23:30:00Z",
          timeZone: "+02:00",
        },
        recurrence: { rules: ["FREQ=WEEKLY;BYDAY=TU;COUNT=3"], additional: [], excluded: [] },
      },
    ],
  ])("%s take place on the same dates", (_name, changes) => {
    const event = feedEvent(changes);
    const dates = expandSeries(event, year);
    expect(dates.length).toBeGreaterThan(1);
    expect(expandSeries(readOne(changes), year)).toEqual(dates);
  });

  test("keep their changed occurrences, under the same identifier", () => {
    const recurrence = { rules, additional: [], excluded: [] };
    const change = feedEvent({
      recurrenceId: "2027-03-08T17:00:00Z",
      title: "Moved",
      time: {
        ...timed,
        startsAt: "2027-03-09T17:00:00Z",
        endsAt: "2027-03-09T19:00:00Z",
        timeZone: "UTC",
      },
    });
    const series = {
      event: feedEvent({ recurrence }),
      changes: [change],
      hidden: ["2027-03-15T17:00:00Z"],
    };
    expect(linesOf(series)).toContain("RECURRENCE-ID;TZID=Europe/Berlin:20270308T180000");
    expect(readBack(series)).toMatchObject([
      { uid: "b2c7", recurrence: { rules, excluded: ["2027-03-15T17:00:00Z"] } },
      { uid: "b2c7", recurrenceId: "2027-03-08T17:00:00Z", title: "Moved", time: change.time },
    ]);
  });

  test("can consist of a changed occurrence alone", () => {
    const change = feedEvent({ recurrenceId: "2027-03-08", time: days });
    expect(readBack({ event: null, changes: [change], hidden: [] })).toMatchObject([
      { uid: "b2c7", recurrenceId: "2027-03-08", time: days },
    ]);
  });

  test.each(["FREQ=SECONDLY", "FREQ=MINUTELY;INTERVAL=5", "FREQ=NEVER", "nonsense"])(
    "lose the rule %s and keep their start",
    (rule) => {
      const event = readOne({ recurrence: { rules: [rule], additional: [], excluded: [] } });
      expect(event).toMatchObject({ time: timed, recurrence: null });
    },
  );
});

test("the same events give the same text", () => {
  expect(writeFeed("Test", [single()])).toBe(writeFeed("Test", [single()]));
  expect(parseFeed(writeFeed("Empty", []))).toEqual({ name: "Empty", events: [], problems: [] });
});
