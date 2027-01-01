import { describe, expect, test } from "vitest";

import type { EventTime, Recurrence } from "../events/source-event.ts";
import { isOver } from "./is-over.ts";

const berlin = "Europe/Berlin";
// A Monday, 18:00 to 19:30 in Berlin
const lesson: EventTime = {
  allDay: false,
  startsAt: "2027-03-22T17:00:00Z",
  endsAt: "2027-03-22T18:30:00Z",
  timeZone: berlin,
};
const day: EventTime = { allDay: true, startsOn: "2027-03-22", endsOn: "2027-03-23" };

const check = (time: EventTime, now: string, recurrence: Partial<Recurrence> | null = null) =>
  isOver(
    { time, recurrence: recurrence && { rules: [], additional: [], excluded: [], ...recurrence } },
    now,
    berlin,
  );

describe("a single event", () => {
  test("is over when it ends", () => {
    expect(check(lesson, "2027-03-22T18:29:59Z")).toBe(false);
    expect(check(lesson, "2027-03-22T18:30:00Z")).toBe(true);
  });

  test("on a whole day is over at midnight in the source's time zone", () => {
    expect(check(day, "2027-03-22T22:59:59Z")).toBe(false);
    expect(check(day, "2027-03-22T23:00:00Z")).toBe(true);
  });
});

describe("a series", () => {
  test("is over when its last date ends, in local time", () => {
    const recurrence = { rules: ["FREQ=WEEKLY;COUNT=2"] };
    // 18:00 in Berlin is an hour earlier in UTC after the clock change.
    expect(check(lesson, "2027-03-29T17:29:59Z", recurrence)).toBe(false);
    expect(check(lesson, "2027-03-29T17:30:00Z", recurrence)).toBe(true);
  });

  test("without an end is never over", () => {
    expect(check(lesson, "2060-01-01T00:00:00Z", { rules: ["FREQ=YEARLY"] })).toBe(false);
    expect(check(day, "2060-01-01T00:00:00Z", { rules: ["FREQ=YEARLY"] })).toBe(false);
  });

  test.each(["20270329", "20270329T180000", "20270329T160000Z"])(
    "includes the last date with UNTIL=%s",
    (until) => {
      const recurrence = { rules: [`FREQ=WEEKLY;UNTIL=${until}`] };
      expect(check(lesson, "2027-03-29T16:00:00Z", recurrence)).toBe(false);
      expect(check(lesson, "2027-04-01T00:00:00Z", recurrence)).toBe(true);
    },
  );

  test("lasts until its last additional date", () => {
    const recurrence = { additional: ["2027-05-01T10:00:00Z"] };
    expect(check(lesson, "2027-05-01T11:29:00Z", recurrence)).toBe(false);
    expect(check(lesson, "2027-05-01T11:30:00Z", recurrence)).toBe(true);
  });

  test("does not count excluded dates, given as an instant or as a day", () => {
    const recurrence = {
      rules: ["FREQ=WEEKLY;COUNT=3"],
      excluded: ["2027-03-29T16:00:00Z", "2027-04-05"],
    };
    expect(check(lesson, "2027-03-23T00:00:00Z", recurrence)).toBe(true);
  });

  test("with an unusable rule has only its start", () => {
    const recurrence = { rules: ["FREQ=SOMETIMES"] };
    expect(check(lesson, "2027-03-22T18:00:00Z", recurrence)).toBe(false);
    expect(check(lesson, "2027-03-23T00:00:00Z", recurrence)).toBe(true);
  });

  test.each([
    ["FREQ=SECONDLY", false],
    ["FREQ=DAILY;BYMONTH=2;BYMONTHDAY=30", true],
  ])("with the hostile rule %s is checked quickly", { timeout: 2_000 }, (rule, over) => {
    expect(check(lesson, "2037-01-01T00:00:00Z", { rules: [rule] })).toBe(over);
  });
});
