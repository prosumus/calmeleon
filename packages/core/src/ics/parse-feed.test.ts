import * as fc from "fast-check";
import ICAL from "ical.js";
import { describe, expect, test } from "vitest";

import { NO_FURTHER_FIELDS } from "../events/further-fields.ts";
import { parseFeed, type ParseFeedOptions } from "./parse-feed.ts";
import { FeedFormatError } from "./parsed-feed.ts";

const calendar = (...lines: string[]) =>
  ["BEGIN:VCALENDAR", "VERSION:2.0", ...lines, "END:VCALENDAR", ""].join("\r\n");

const event = (...lines: string[]) => ["BEGIN:VEVENT", ...lines, "END:VEVENT"];

const start = "DTSTART:20270220T180000Z";

/** Parses a calendar with one event that has the given lines. */
function parseOne(lines: string[], options?: ParseFeedOptions & { calendarLines?: string[] }) {
  const text = calendar(...(options?.calendarLines ?? []), ...event("UID:1", ...lines));
  const { events, problems } = parseFeed(text, options);
  expect(events).toHaveLength(1);
  return { ...events[0]!, problems: problems.map(({ code }) => code) };
}

const formatError = (code: string) =>
  expect.objectContaining({ name: "FeedFormatError", code }) as unknown;

describe("file", () => {
  test("reads all fields of an event", () => {
    const text = calendar(
      "X-WR-CALNAME:Stadt\\, Kultur",
      ...event(
        "UID:lesung@example.org",
        start,
        "DTEND:20270220T193000Z",
        "SUMMARY: Lesung\\, für Kinder ",
        "DESCRIPTION:Zeile 1\\nZeile 2",
        "LOCATION:Saal",
        'ORGANIZER;CN="Bücherei, Mitte":mailto:info@example.org',
        "CONTACT:Telefon 123",
        "CATEGORIES:Kinder,Lesung",
        "CATEGORIES:Lesung, ,Kultur",
        "URL:https://example.org/lesung",
        "STATUS:TENTATIVE",
        "CLASS:CONFIDENTIAL",
      ),
    );

    expect(parseFeed(text)).toEqual({
      name: "Stadt, Kultur",
      problems: [],
      events: [
        {
          uid: "lesung@example.org",
          recurrenceId: null,
          title: "Lesung, für Kinder",
          description: "Zeile 1\nZeile 2",
          location: "Saal",
          organizer: { name: "Bücherei, Mitte", address: "info@example.org" },
          contact: "Telefon 123",
          categories: ["Kinder", "Lesung", "Kultur"],
          url: "https://example.org/lesung",
          status: "tentative",
          visibility: "confidential",
          time: {
            allDay: false,
            startsAt: "2027-02-20T18:00:00Z",
            endsAt: "2027-02-20T19:30:00Z",
            timeZone: "UTC",
          },
          recurrence: null,
          ...NO_FURTHER_FIELDS,
          properties: { STATUS: ["TENTATIVE"], CLASS: ["CONFIDENTIAL"] },
          raw: expect.stringMatching(/^BEGIN:VEVENT\r\n[^]*\r\nEND:VEVENT$/) as unknown,
        },
      ],
    });
  });

  test("gives missing and empty fields a fixed value", () => {
    expect(parseOne([start, "LOCATION:", "DESCRIPTION:  ", "ORGANIZER:"])).toMatchObject({
      title: null,
      description: null,
      location: null,
      organizer: null,
      contact: null,
      categories: [],
      url: null,
      status: "confirmed",
      visibility: "public",
    });
  });

  test("accepts an empty calendar", () => {
    expect(parseFeed(calendar())).toEqual({ name: null, events: [], problems: [] });
  });

  test("joins folded lines and accepts other line ends", () => {
    const text = calendar(...event("UID:1", start, "SUMMARY:Lan", " ger Ti", "\ttel", ""));

    for (const variant of [text, text.replaceAll("\r\n", "\n"), `\uFEFF${text}`]) {
      expect(parseFeed(variant).events[0]?.title).toBe("Langer Titel");
    }
  });

  test("reads several calendars in one file and ignores other components", () => {
    const todo = ["BEGIN:VTODO", "UID:todo", "SUMMARY:Aufgabe", "END:VTODO"];
    const text =
      calendar(...todo, ...event("UID:1", start)) + calendar(...event("UID:2", start), ...todo);

    expect(parseFeed(text).events.map(({ uid }) => uid)).toEqual(["1", "2"]);
  });

  test.each(["", "<!DOCTYPE html><title>Login</title>", "BEGIN:VEVENT\nEND:VEVENT"])(
    "refuses a file without a calendar: %j",
    (text) => {
      expect(() => parseFeed(text)).toThrow(formatError("not-a-calendar"));
    },
  );

  test("refuses a truncated file wherever it is cut", () => {
    const text = calendar(...event("UID:1", start), ...event("UID:2", start));
    const body = text.indexOf("VERSION");
    const end = text.indexOf("END:VCALENDAR") + "END:VCALENDA".length;

    for (let length = body; length <= end; length += 1) {
      expect(() => parseFeed(text.slice(0, length))).toThrow(formatError("truncated"));
    }
    expect(() => parseFeed(text.slice(0, body) + text)).toThrow(formatError("truncated"));
  });

  test("refuses an unknown default time zone", () => {
    expect(() => parseFeed(calendar(), { defaultTimeZone: "Europe/Nowhere" })).toThrow(RangeError);
  });
});

describe("further fields", () => {
  const nobody = { name: null, shortName: null, uid: null, email: null, phone: null, url: null };

  test("reads what is known about the organiser, the place and the position", () => {
    expect(
      parseOne([
        start,
        "X-ORGANIZER-SHORT:KA",
        "X-ORGANIZER-UID:org-1",
        "X-ORGANIZER-EMAIL:mailto:info@example.org",
        "X-ORGANIZER-PHONE;VALUE=URI:tel:+49 30 123",
        "X-ORGANIZER-URL;VALUE=URI:https://example.org/a,b?c=d;e",
        "X-LOCATION-SHORT:RH",
        "x-location-uid:place-1",
        "X-LOCATION-ADDRESS:Hauptstr. 1\\, 12345 Musterstadt\\nHinterhaus \\\\ Tor",
        "GEO:52.5;13.25",
        "X-GEO-ACCURACY:exact",
      ]),
    ).toMatchObject({
      organizer: null,
      organizerDetails: {
        shortName: "KA",
        uid: "org-1",
        email: "info@example.org",
        phone: "+49 30 123",
        url: "https://example.org/a,b?c=d;e",
      },
      locationDetails: {
        shortName: "RH",
        uid: "place-1",
        address: "Hauptstr. 1, 12345 Musterstadt\nHinterhaus \\ Tor",
      },
      position: { latitude: 52.5, longitude: 13.25, accuracy: "EXACT" },
      properties: {},
    });
  });

  const a = { ...nobody, name: "A", uid: "1", email: "a@example.org" };
  const b = { ...nobody, name: "B", uid: "2", phone: "5", url: "https://b.example.org" };
  test.each([
    [
      "details behind each name",
      [
        "X-CO-ORGANIZER:A",
        "X-CO-ORGANIZER-UID:1",
        "X-CO-ORGANIZER-EMAIL:a@example.org",
        "X-CO-ORGANIZER:B",
        "X-CO-ORGANIZER-PHONE:5",
        "X-CO-ORGANIZER-UID:2",
        "X-CO-ORGANIZER-URL:https://b.example.org",
      ],
      [a, b],
    ],
    [
      "all names first, and a detail that could belong to either",
      [
        "X-CO-ORGANIZER:A",
        "X-CO-ORGANIZER:B",
        "X-CO-ORGANIZER-UID:1",
        "X-CO-ORGANIZER-UID:2",
        "X-CO-ORGANIZER-PHONE:5",
      ],
      [
        { ...nobody, name: "A", uid: "1" },
        { ...nobody, name: "B", uid: "2" },
      ],
    ],
    [
      "a detail before the first name",
      ["X-CO-ORGANIZER-UID:1", "X-CO-ORGANIZER:A", "X-CO-ORGANIZER-UID:2", "X-CO-ORGANIZER:B"],
      [
        { ...nobody, name: "A", uid: "1" },
        { ...nobody, name: "B", uid: "2" },
      ],
    ],
    [
      "names written like an organiser, and empty ones",
      ["X-CO-ORGANIZER;CN=A:mailto:a@example.org", "X-CO-ORGANIZER:", "X-CO-ORGANIZER:mailto:x@y"],
      [{ ...nobody, name: "A" }],
    ],
  ])("co-organisers: %s", (_, lines, expected) => {
    expect(parseOne([start, ...lines]).coOrganizers).toEqual(expected);
  });

  test.each(["GEO:0;0", "GEO:91;0", "GEO:x", "GEO:52", "GEO:1;2;3", "GEO:"])(
    "ignores the position %s",
    (line) => {
      expect(parseOne([start, line])).toMatchObject({ position: null, problems: [] });
    },
  );

  test("keeps any other property, but no participants, files or dates", () => {
    const { properties, raw } = parseOne([
      start,
      "X-SCRATCH:one\\, two",
      "x-scratch:three",
      "X-EMPTY:",
      "X-WHEN;VALUE=DATE-TIME:garbage",
      "RESOURCES:Beamer,Flipchart",
      "ATTENDEE;CN=Somebody:mailto:somebody@example.org",
      "ATTACH:https://example.org/file",
      "DTSTAMP:20270101T000000Z",
      "SEQUENCE:3",
    ]);
    expect(properties).toEqual({
      "X-SCRATCH": ["one, two", "three"],
      "X-WHEN": [expect.any(String)],
      RESOURCES: ["Beamer", "Flipchart"],
    });
    expect(raw).not.toContain("somebody");
  });
});

describe("faulty events", () => {
  test.each([
    ["a line without a colon", [start, "SUMMARY:Erste Zeile", "zweite Zeile"]],
    ["no start", ["SUMMARY:Ohne Datum"]],
    ["an empty start", ["DTSTART:"]],
    ["a start that is no date", ["DTSTART:morgen"]],
    ["a day that does not exist", ["DTSTART;VALUE=DATE:20270230"]],
    ["an invalid rule", [start, "RRULE:FREQ=SOMETIMES"]],
    ["an invalid excluded date", [start, "RRULE:FREQ=DAILY", "EXDATE:20271399T180000Z"]],
  ])("skips only the event with %s", (_name, lines) => {
    const text = calendar(
      ...event("UID:before", start),
      ...event("UID:faulty", ...lines),
      ...event("UID:after", start),
    );
    const { events, problems } = parseFeed(text);

    expect(events.map(({ uid }) => uid)).toEqual(["before", "after"]);
    expect(problems).toEqual([
      { code: "invalid-event", position: 2, uid: "faulty", skipped: true },
    ]);
  });

  test("skips an event without an end and keeps the next one", () => {
    const text = calendar("BEGIN:VEVENT", "UID:open", start, ...event("UID:2", start));
    const { events, problems } = parseFeed(text);

    expect(events.map(({ uid }) => uid)).toEqual(["2"]);
    expect(problems).toMatchObject([{ code: "invalid-event", uid: "open" }]);
  });

  test("reports a faulty event without UID", () => {
    const text = calendar(...event("SUMMARY:x"), ...event("UID:", "x"), ...event("UID:1", start));

    expect(parseFeed(text).problems.map(({ uid }) => uid)).toEqual([null, null]);
  });

  test("refuses a file in which every event is faulty", () => {
    expect(() => parseFeed(calendar(...event("UID:1")))).toThrow(formatError("no-valid-event"));
  });

  test("makes the same identifier each time for an event without UID", () => {
    const text = calendar(
      ...event(start, "SUMMARY:Lesung"),
      ...event("DTSTART;VALUE=DATE:20270220", "UID: "),
    );
    const { events, problems } = parseFeed(text);

    expect(events.map(({ uid }) => uid)).toEqual([
      "missing-uid:2027-02-20T18:00:00Z:Lesung",
      "missing-uid:2027-02-20:",
    ]);
    expect(problems.map(({ code, skipped }) => [code, skipped])).toEqual([
      ["missing-uid", false],
      ["missing-uid", false],
    ]);
  });

  test("limits the length of identifiers", () => {
    const text = calendar(
      ...event(start, `SUMMARY:${"x".repeat(1_000)}`),
      ...event(start, `UID:${"x".repeat(501)}`),
    );
    const { events, problems } = parseFeed(text);

    expect(events.map(({ uid }) => uid.length)).toEqual([500]);
    expect(problems.map(({ code }) => code)).toEqual(["missing-uid", "invalid-event"]);
  });

  test.each([
    ["the later one in the file", [], [], "B"],
    ["the higher sequence", ["SEQUENCE:10"], ["SEQUENCE:9"], "A"],
    ["the later change", ["DTSTAMP:20270102T000000Z"], ["DTSTAMP:20270101T000000Z"], "A"],
    [
      "the later change by any of its dates",
      ["DTSTAMP:20270101T000000Z", "LAST-MODIFIED:20270103T000000Z"],
      ["DTSTAMP:20270102T000000Z"],
      "A",
    ],
  ])("keeps %s of two events with the same UID", (_name, first, second, expected) => {
    const text = calendar(
      ...event("UID:1", start, "SUMMARY:A", ...first),
      ...event("UID:1", start, "SUMMARY:B", ...second),
    );
    const { events, problems } = parseFeed(text);

    expect(events.map(({ title }) => title)).toEqual([expected]);
    expect(problems).toEqual([
      { code: "duplicate", position: expected === "A" ? 2 : 1, uid: "1", skipped: true },
    ]);
  });
});

describe("personal data", () => {
  test("drops attendees everywhere, also when folded", () => {
    const { raw } = parseOne([
      start,
      'ATTENDEE;CN="Erika',
      '  Muster";ROLE=REQ-PARTICIPANT:mailto:erika@',
      " example.org",
      "attendee:mailto:erika@example.org",
      "SUMMARY:Treffen",
      "BEGIN:VALARM",
      "ACTION:EMAIL",
      "ATTENDEE:mailto:erika@example.org",
      "END:VALARM",
    ]);

    expect(raw).toContain("SUMMARY:Treffen");
    expect(raw).not.toMatch(/attendee|erika|muster|example\.org/i);
  });

  test.each([
    ["ORGANIZER:MAILTO:info@example.org", { name: null, address: "info@example.org" }],
    ["ORGANIZER;CN=Bücherei:invalid:nomail", { name: "Bücherei", address: null }],
    ["ORGANIZER;CN=Bücherei:", { name: "Bücherei", address: null }],
    ["ORGANIZER:https://example.org", { name: null, address: "https://example.org" }],
  ])("reads the organiser from %j", (line, expected) => {
    expect(parseOne([start, line]).organizer).toEqual(expected);
  });

  test.each([
    ["CLASS:PUBLIC", "public"],
    ["CLASS:private", "private"],
    ["CLASS:CONFIDENTIAL", "confidential"],
    ["CLASS:X-INTERN", "private"],
  ])("reads the visibility from %s", (line, expected) => {
    expect(parseOne([start, line]).visibility).toBe(expected);
  });

  test.each([
    ["STATUS:CANCELLED", "cancelled"],
    ["STATUS:confirmed", "confirmed"],
    ["STATUS:X-OTHER", "confirmed"],
  ])("reads the status from %s", (line, expected) => {
    expect(parseOne([start, line]).status).toBe(expected);
  });
});

describe("end", () => {
  const timed = (endsAt: string) => ({ startsAt: "2027-02-20T18:00:00Z", endsAt });
  const allDay = (endsOn: string) => ({ startsOn: "2027-02-20", endsOn });
  const day = "DTSTART;VALUE=DATE:20270220";

  test.each([
    ["a timed event without an end", [start], timed("2027-02-20T18:00:00Z"), []],
    ["a duration", [start, "DURATION:PT1H30M"], timed("2027-02-20T19:30:00Z"), []],
    ["weeks", [start, "DURATION:P1W"], timed("2027-02-27T18:00:00Z"), []],
    [
      "an end before the start",
      [start, "DTEND:20270220T170000Z"],
      timed("2027-02-20T18:00:00Z"),
      ["invalid-end"],
    ],
    [
      "an end without a time",
      [start, "DTEND;VALUE=DATE:20270221"],
      timed("2027-02-20T18:00:00Z"),
      ["invalid-end"],
    ],
    ["an all-day event without an end", [day], allDay("2027-02-21"), []],
    ["several days", [day, "DTEND;VALUE=DATE:20270223"], allDay("2027-02-23"), []],
    ["an end on the start day", [day, "DTEND;VALUE=DATE:20270220"], allDay("2027-02-21"), []],
    [
      "an all-day end before the start",
      [day, "DTEND;VALUE=DATE:20270219"],
      allDay("2027-02-21"),
      ["invalid-end"],
    ],
    [
      "an all-day event that ends at a time",
      [day, "DTEND:20270221T100000Z"],
      allDay("2027-02-21"),
      ["invalid-end"],
    ],
    ["an all-day duration", [day, "DURATION:P2D"], allDay("2027-02-22"), []],
    ["a start that only looks like a day", ["DTSTART:20270220"], allDay("2027-02-21"), []],
  ])("reads %s", (_name, lines, time, problems) => {
    expect(parseOne(lines)).toMatchObject({ time, problems });
  });
});

describe("time zones", () => {
  const vtimezone = (tzid: string, ...extra: string[]) => [
    "BEGIN:VTIMEZONE",
    `TZID:${tzid}`,
    ...extra,
    "BEGIN:STANDARD",
    "DTSTART:16010101T030000",
    "TZOFFSETFROM:+0200",
    "TZOFFSETTO:+0100",
    "RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=10",
    "END:STANDARD",
    "BEGIN:DAYLIGHT",
    "DTSTART:16010101T020000",
    "TZOFFSETFROM:+0100",
    "TZOFFSETTO:+0200",
    "RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=3",
    "END:DAYLIGHT",
    "END:VTIMEZONE",
  ];
  const fixed = (tzid: string, offset: string, ...extra: string[]) => [
    "BEGIN:VTIMEZONE",
    `TZID:${tzid}`,
    "BEGIN:STANDARD",
    "DTSTART:19700101T000000",
    `TZOFFSETFROM:${offset}`,
    `TZOFFSETTO:${offset}`,
    ...extra,
    "END:STANDARD",
    "END:VTIMEZONE",
  ];
  const at = (local: string, tzid?: string, calendarLines: string[] = []) => {
    const { time, problems } = parseOne([`DTSTART${tzid ? `;TZID=${tzid}` : ""}:${local}`], {
      calendarLines,
    });
    return time.allDay ? undefined : [time.startsAt, time.timeZone, ...problems];
  };

  test.each([
    ["Europe/Berlin", "Europe/Berlin", "16"],
    ["europe/berlin", "Europe/Berlin", "16"],
    ["America/New_York", "America/New_York", "22"],
    ["W. Europe Standard Time", "Europe/Berlin", "16"],
    ["Pacific Standard Time", "America/Los_Angeles", "01"],
    ["/mozilla.org/20050126_1/Europe/Berlin", "Europe/Berlin", "16"],
    ["/example.org/America/Argentina/Buenos_Aires", "America/Argentina/Buenos_Aires", "21"],
  ])("knows %s without a definition in the file", (tzid, timeZone, hour) => {
    const day = hour === "01" ? "02" : "01";

    expect(at("20270701T180000", tzid)).toEqual([`2027-07-${day}T${hour}:00:00Z`, timeZone]);
  });

  test("uses the default for times without a time zone", () => {
    expect(at("20270701T180000")).toEqual(["2027-07-01T16:00:00Z", "Europe/Berlin"]);
    expect(
      parseOne(["DTSTART:20270701T180000"], { defaultTimeZone: "America/New_York" }).time,
    ).toMatchObject({ startsAt: "2027-07-01T22:00:00Z", timeZone: "America/New_York" });
  });

  test("uses the default for an unknown name and says so", () => {
    expect(at("20270701T180000", "Irgendwo")).toEqual([
      "2027-07-01T16:00:00Z",
      "Europe/Berlin",
      "unknown-time-zone",
    ]);
  });

  test("prefers the runtime to a wrong definition of a known zone", () => {
    const calendarLines = fixed("Europe/Berlin", "+0900");

    expect(at("20270701T180000", "Europe/Berlin", calendarLines)?.[0]).toBe("2027-07-01T16:00:00Z");
  });

  test("recognises a zone by the location in its definition", () => {
    const calendarLines = vtimezone("Eigene", "X-LIC-LOCATION:Europe/Vienna");

    expect(at("20270701T180000", "Eigene", calendarLines)?.[1]).toBe("Europe/Vienna");
  });

  test.each(["20270701T180000", "20270101T180000"])(
    "recognises a definition that equals the default at %s",
    (local) => {
      const tzid = '"(UTC+01:00) Amsterdam, Berlin, Rom"';
      const calendarLines = vtimezone(tzid.replaceAll('"', ""));

      expect(at(local, tzid, calendarLines)).toEqual(at(local));
    },
  );

  test.each([
    ["+0530", "2027-07-01T12:30:00Z", "+05:30"],
    ["-0330", "2027-07-01T21:30:00Z", "-03:30"],
  ])("uses the offset %s of another definition", (offset, startsAt, timeZone) => {
    expect(at("20270701T180000", "Eigene", fixed("Eigene", offset))).toEqual([
      startsAt,
      timeZone,
      "unknown-time-zone",
    ]);
  });

  test.each([
    ["with a rule that could run for minutes", fixed("Eigene", "+0530", "RRULE:FREQ=SECONDLY")],
    ["with many seconds a year", fixed("Eigene", "+0530", "RRULE:FREQ=YEARLY;BYSECOND=1,2")],
    ["that is not valid", ["BEGIN:VTIMEZONE", "TZID:Eigene", "kaputt", "END:VTIMEZONE"]],
    ["without a name", fixed("", "+0530")],
  ])("ignores a definition %s", (_name, calendarLines) => {
    expect(at("20270701T180000", "Eigene", calendarLines)).toEqual([
      "2027-07-01T16:00:00Z",
      "Europe/Berlin",
      "unknown-time-zone",
    ]);
  });

  test.each([
    ["before the clocks go forward", "20270328T015959", "2027-03-28T00:59:59Z"],
    ["in the hour that is left out", "20270328T023000", "2027-03-28T01:30:00Z"],
    ["after the clocks go forward", "20270328T030000", "2027-03-28T01:00:00Z"],
    ["in the hour that comes twice", "20271031T023000", "2027-10-31T00:30:00Z"],
    ["after the clocks go back", "20271031T030000", "2027-10-31T02:00:00Z"],
  ])("converts a time %s", (_name, local, startsAt) => {
    expect(at(local, "Europe/Berlin")).toEqual([startsAt, "Europe/Berlin"]);
  });

  test("counts days of a duration by the calendar and hours by the clock", () => {
    const from = "DTSTART;TZID=Europe/Berlin:20270327T180000";

    expect(parseOne([from, "DURATION:P1D"]).time).toMatchObject({ endsAt: "2027-03-28T16:00:00Z" });
    expect(parseOne([from, "DURATION:PT24H"]).time).toMatchObject({
      endsAt: "2027-03-28T17:00:00Z",
    });
  });
});

describe("series", () => {
  test("reads the rule, additional and excluded dates", () => {
    const { recurrence, problems } = parseOne([
      "DTSTART;TZID=Europe/Berlin:20270301T180000",
      "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270630T160000Z",
      "RDATE;TZID=Europe/Berlin:20270501T180000,20270402T180000",
      "RDATE;VALUE=DATE:20270601",
      "EXDATE;TZID=Europe/Berlin:20270308T180000",
      "EXDATE:20270405T160000Z,20270405T160000Z",
      "EXDATE;VALUE=DATE:20270412",
    ]);

    expect(problems).toEqual([]);
    expect(recurrence).toEqual({
      rules: ["FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270630T160000Z"],
      additional: ["2027-04-02T16:00:00Z", "2027-05-01T16:00:00Z", "2027-06-01T16:00:00Z"],
      excluded: ["2027-03-08T17:00:00Z", "2027-04-05T16:00:00Z", "2027-04-12"],
    });
  });

  test("keeps calendar dates in an all-day series", () => {
    const { recurrence } = parseOne([
      "DTSTART;VALUE=DATE:20270301",
      "RRULE:FREQ=DAILY;COUNT=5",
      "RDATE;VALUE=DATE:20270401",
      "EXDATE;TZID=Europe/Berlin:20270302T000000",
    ]);

    expect(recurrence).toEqual({
      rules: ["FREQ=DAILY;COUNT=5"],
      additional: ["2027-04-01"],
      excluded: ["2027-03-02"],
    });
  });

  test("reads the start of additional periods", () => {
    const { recurrence, problems } = parseOne([
      start,
      "RDATE;VALUE=PERIOD:20270301T180000Z/PT1H,20270302T180000Z/20270302T190000Z",
    ]);

    expect(recurrence?.additional).toEqual(["2027-03-01T18:00:00Z", "2027-03-02T18:00:00Z"]);
    expect(problems).toEqual(["ignored-duration"]);
  });

  test("is not a series with excluded dates alone", () => {
    expect(parseOne([start, "EXDATE:20270220T180000Z"]).recurrence).toBeNull();
  });

  test("identifies a moved date by its original start, in whatever zone it is written", () => {
    const moved = (recurrenceId: string, title: string) =>
      event("UID:1", recurrenceId, "DTSTART:20270309T180000Z", `SUMMARY:${title}`);
    const text = calendar(
      ...event("UID:1", "DTSTART;TZID=Europe/Berlin:20270301T180000", "RRULE:FREQ=WEEKLY"),
      ...moved("RECURRENCE-ID;TZID=Europe/Berlin:20270308T180000", "alt"),
      ...moved("RECURRENCE-ID:20270308T170000Z", "neu"),
      ...moved("RECURRENCE-ID;VALUE=DATE:20270315", "Tag"),
    );
    const { events, problems } = parseFeed(text);

    expect(events.map(({ recurrenceId, title }) => [recurrenceId, title])).toEqual([
      [null, null],
      ["2027-03-08T17:00:00Z", "neu"],
      ["2027-03-15", "Tag"],
    ]);
    expect(problems.map(({ code, position }) => [code, position])).toEqual([["duplicate", 2]]);
  });

  test("applies a change to all following dates only once and ignores a rule in it", () => {
    const result = parseOne([
      start,
      "RECURRENCE-ID;RANGE=THISANDFUTURE:20270220T170000Z",
      "RRULE:FREQ=DAILY",
    ]);

    expect(result).toMatchObject({ recurrence: null, problems: ["ignored-range"] });
  });
});

describe("generated input", () => {
  test("any text is read or refused with a format error", async () => {
    const line = fc.oneof(
      fc.string(),
      fc.constantFrom(
        "BEGIN:VCALENDAR",
        "END:VCALENDAR",
        "BEGIN:VEVENT",
        "END:VEVENT",
        "BEGIN:VTIMEZONE",
        "END:VTIMEZONE",
        "TZID:x",
        "DTSTART;TZID=x:20270101T100000",
        start,
      ),
    );
    await fc.assert(
      fc.property(fc.array(line), (lines) => {
        for (const text of [lines.join("\r\n"), calendar(...lines)]) {
          try {
            parseFeed(text);
          } catch (error) {
            expect(error).toBeInstanceOf(FeedFormatError);
          }
        }
      }),
    );
  });

  test("texts and times written by ical.js come back unchanged", async () => {
    const text = fc
      .string({ unit: "grapheme", minLength: 1, maxLength: 200 })
      // ICS cannot hold control characters.
      .map((value) => value.replace(/\p{Cc}/gu, "").trim())
      .filter(Boolean);
    const date = fc.date({
      min: new Date("1971-01-01"),
      max: new Date("2100-01-01"),
      noInvalidDate: true,
    });
    await fc.assert(
      fc.property(fc.array(fc.record({ title: text, description: text, date })), (items) => {
        const root = new ICAL.Component("vcalendar");
        for (const [index, { title, description, date }] of items.entries()) {
          const component = new ICAL.Component("vevent");
          component.addPropertyWithValue("uid", String(index));
          component.addPropertyWithValue("summary", title);
          component.addPropertyWithValue("description", description);
          component.addPropertyWithValue("dtstart", ICAL.Time.fromJSDate(date, true));
          root.addSubcomponent(component);
        }

        const { events, problems } = parseFeed(root.toString());

        expect(problems).toEqual([]);
        expect(
          events.map(({ title, description, time }) => [
            title,
            description,
            !time.allDay && time.startsAt,
          ]),
        ).toEqual(
          items.map(({ title, description, date }) => [
            title,
            description,
            date.toISOString().replace(/\.\d+Z$/, "Z"),
          ]),
        );
      }),
    );
  });
});
