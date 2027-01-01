import { expect, test } from "vitest";

import { dayOf, eventTimes, groupByDay, shownTime } from "./event-times.ts";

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

const timed = (startsAt: string, endsAt: string) => ({
  startsAt,
  endsAt,
  startsOn: null,
  endsOn: null,
});
const allDay = (startsOn: string, endsOn: string) => ({
  startsAt: `${startsOn}T00:00:00Z`,
  endsAt: `${endsOn}T00:00:00Z`,
  startsOn,
  endsOn,
});

test.each([
  ["a concert", timed("2027-03-27T18:00:00Z", "2027-03-27T20:00:00Z"), "sameDay", "27"],
  [
    "a party until the morning",
    timed("2027-03-27T20:00:00Z", "2027-03-28T02:00:00Z"),
    "sameDay",
    "27",
  ],
  ["a camp", timed("2027-03-27T08:00:00Z", "2027-03-29T15:00:00Z"), "severalDays", "27"],
  ["a start without an end", timed("2027-03-27T18:00:00Z", "2027-03-27T18:00:00Z"), "moment", "27"],
  [
    "a start after midnight here",
    timed("2027-03-27T23:30:00Z", "2027-03-28T00:30:00Z"),
    "sameDay",
    "28",
  ],
  ["a fair of one day", allDay("2027-03-27", "2027-03-28"), "allDay", "27"],
  ["a fair of two days", allDay("2027-03-27", "2027-03-29"), "allDays", "27"],
])("%s is shown on its day", (_name, occurrence, key, day) => {
  expect(shownTime(occurrence)).toMatchObject({ key, day: new Date(`2027-03-${day}T12:00:00Z`) });
});

test("dates stand under their days, and what goes on already under the first", () => {
  const items = [
    { name: "exhibition", occurrence: allDay("2027-03-20", "2027-04-20") },
    { name: "late", occurrence: timed("2027-03-27T23:30:00Z", "2027-03-28T00:30:00Z") },
    { name: "fair", occurrence: allDay("2027-03-27", "2027-03-28") },
    { name: "concert", occurrence: timed("2027-03-28T18:00:00Z", "2027-03-28T20:00:00Z") },
  ];
  const groups = groupByDay(items, Temporal.PlainDate.from("2027-03-27"));

  expect(
    groups.map(({ day, items }) => [day.toISOString(), items.map(({ name }) => name)]),
  ).toEqual([
    ["2027-03-27T12:00:00.000Z", ["exhibition", "fair"]],
    ["2027-03-28T12:00:00.000Z", ["late", "concert"]],
  ]);
  expect(groupByDay([], dayOf(new Date()))).toEqual([]);
});
