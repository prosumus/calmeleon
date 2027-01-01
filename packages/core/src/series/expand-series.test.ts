import * as fc from "fast-check";
import { describe, expect, test } from "vitest";

import type { EventTime, Recurrence } from "../events/source-event.ts";
import { expandSeries, MAX_DATES, type SeriesWindow } from "./expand-series.ts";

const year: SeriesWindow = { from: "2027-01-01T00:00:00Z", to: "2028-01-01T00:00:00Z" };

const timed = (startsAt: string, endsAt: string, timeZone = "Europe/Berlin"): EventTime => ({
  allDay: false,
  startsAt,
  endsAt,
  timeZone,
});
// A Monday, 18:00 to 19:30 in Berlin, a week before the clocks go forward
const lesson = timed("2027-03-22T17:00:00Z", "2027-03-22T18:30:00Z");
const allDay = (startsOn: string, endsOn: string): EventTime => ({
  allDay: true,
  startsOn,
  endsOn,
});

const expand = (time: EventTime, recurrence: Partial<Recurrence> | null, window = year) =>
  expandSeries(
    { time, recurrence: recurrence && { rules: [], additional: [], excluded: [], ...recurrence } },
    window,
  );

describe("dates", () => {
  test("of a single event are its start", () => {
    expect(expand(lesson, null)).toEqual(["2027-03-22T17:00:00Z"]);
    expect(expand(allDay("2027-03-22", "2027-03-24"), null)).toEqual(["2027-03-22"]);
  });

  test("keep their local time when daylight saving begins and ends", () => {
    expect(expand(lesson, { rules: ["FREQ=WEEKLY;COUNT=3"] })).toEqual([
      "2027-03-22T17:00:00Z",
      "2027-03-29T16:00:00Z",
      "2027-04-05T16:00:00Z",
    ]);
    const autumn = timed("2027-10-25T16:00:00Z", "2027-10-25T17:00:00Z");
    expect(expand(autumn, { rules: ["FREQ=WEEKLY;COUNT=2"] })).toEqual([
      "2027-10-25T16:00:00Z",
      "2027-11-01T17:00:00Z",
    ]);
  });

  test("leave out a local time that the clock change skips", () => {
    const night = timed("2027-03-27T01:30:00Z", "2027-03-27T02:00:00Z");
    expect(expand(night, { rules: ["FREQ=DAILY;UNTIL=20270329"] })).toEqual([
      "2027-03-27T01:30:00Z",
      "2027-03-29T00:30:00Z",
    ]);
  });

  test("of all-day events are days, also where midnight is skipped by a clock change", () => {
    const window = { ...year, timeZone: "America/Havana" };
    expect(
      expand(allDay("2027-03-13", "2027-03-14"), { rules: ["FREQ=DAILY;COUNT=3"] }, window),
    ).toEqual(["2027-03-13", "2027-03-14", "2027-03-15"]);
  });

  test("combine rules and additional dates without repeating one", () => {
    const recurrence = {
      rules: ["FREQ=MONTHLY;BYDAY=-1FR;UNTIL=20270531", "FREQ=WEEKLY;COUNT=2"],
      additional: ["2027-03-29T16:00:00Z", "2027-03-25T09:00:00Z"],
    };
    expect(expand(lesson, recurrence)).toEqual([
      "2027-03-22T17:00:00Z",
      "2027-03-25T09:00:00Z",
      "2027-03-26T17:00:00Z",
      "2027-03-29T16:00:00Z",
      "2027-04-30T16:00:00Z",
      "2027-05-28T16:00:00Z",
    ]);
  });

  test("leave out excluded ones, given as an instant or as a day, and even the first", () => {
    const recurrence = {
      rules: ["FREQ=WEEKLY;COUNT=4"],
      excluded: ["2027-03-22T17:00:00Z", "2027-04-05"],
    };
    expect(expand(lesson, recurrence)).toEqual(["2027-03-29T16:00:00Z", "2027-04-12T16:00:00Z"]);

    const days = { rules: ["FREQ=DAILY;COUNT=3"], excluded: ["2027-03-23"] };
    expect(expand(allDay("2027-03-22", "2027-03-23"), days)).toEqual(["2027-03-22", "2027-03-24"]);
  });
});

describe("window", () => {
  const window = { from: "2027-04-05T16:00:00Z", to: "2027-04-19T16:00:00Z" };

  test("includes its begin but not its end", () => {
    expect(expand(lesson, { rules: ["FREQ=WEEKLY"] }, window)).toEqual([
      "2027-04-05T16:00:00Z",
      "2027-04-12T16:00:00Z",
    ]);
  });

  test("includes what is still running when it begins", () => {
    const rules = ["FREQ=WEEKLY"];
    const during = { ...window, from: "2027-04-05T17:29:59Z" };
    const after = { ...window, from: "2027-04-05T17:30:00Z" };
    expect(expand(lesson, { rules }, during)[0]).toBe("2027-04-05T16:00:00Z");
    expect(expand(lesson, { rules }, after)[0]).toBe("2027-04-12T16:00:00Z");
  });

  test("begins for all-day events with the day in the given time zone", () => {
    const day = allDay("2027-04-05", "2027-04-06");
    const from = "2027-04-05T22:30:00Z"; // 6 April in Berlin, 5 April in London
    expect(expand(day, null, { ...window, from })).toEqual([]);
    expect(expand(day, null, { ...window, from, timeZone: "Europe/London" })).toEqual([
      "2027-04-05",
    ]);
  });

  test("shows the same dates as a larger one, for any rule", async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom("DAILY", "WEEKLY", "MONTHLY"),
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 0, max: 300 }),
        fc.integer({ min: 1, max: 60 }),
        (frequency, interval, offset, length) => {
          const begin = Temporal.Instant.from(year.from).add({ hours: offset * 24 });
          const from = begin.toString();
          const to = begin.add({ hours: length * 24 }).toString();
          const recurrence = { rules: [`FREQ=${frequency};INTERVAL=${interval}`] };
          const inYear = expand(lesson, recurrence);

          expect(expand(lesson, recurrence, { from, to })).toEqual(
            inYear.filter((date) => date >= from && date < to),
          );
        },
      ),
      { numRuns: 50 },
    );
  });
});

describe("hostile and faulty rules", () => {
  test("end a long list", () => {
    expect(expand(lesson, { rules: ["FREQ=HOURLY"] })).toHaveLength(MAX_DATES);
  });

  test.each([
    "FREQ=SECONDLY",
    "FREQ=DAILY;BYMONTH=2;BYMONTHDAY=30",
    "FREQ=SOMETIMES",
    "FREQ=WEEKLY;INTERVAL=0",
    "FREQ=WEEKLY;UNTIL=20271399T000000",
  ])("leave the start of %s", { timeout: 2_000 }, (rule) => {
    expect(expand(lesson, { rules: [rule] })).toEqual(["2027-03-22T17:00:00Z"]);
  });
});
