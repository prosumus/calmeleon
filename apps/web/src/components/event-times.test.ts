import { expect, test } from "vitest";

import { eventTimes } from "./event-times.ts";

test("shows the last day of an all-day event, not the day after it", () => {
  const time = { allDay: true, startsOn: "2027-03-27", endsOn: "2027-03-29" } as const;
  expect(eventTimes(time)).toEqual({
    key: "allDays",
    start: new Date("2027-03-27T12:00:00Z"),
    end: new Date("2027-03-28T12:00:00Z"),
  });
  expect(eventTimes({ ...time, endsOn: "2027-03-28" })).toMatchObject({ key: "allDay" });
});

test("shows a timed event from start to end", () => {
  const [startsAt, endsAt] = ["2027-03-27T17:00:00Z", "2027-03-27T19:00:00Z"];
  expect(eventTimes({ allDay: false, startsAt, endsAt, timeZone: "Europe/Berlin" })).toEqual({
    key: "timed",
    start: new Date(startsAt),
    end: new Date(endsAt),
  });
});
