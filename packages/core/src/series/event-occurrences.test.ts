import { expect, test } from "vitest";

import type { EventTime } from "../events/source-event.ts";
import { listOccurrences, occurrenceWindow } from "./event-occurrences.ts";

const timeZone = "Europe/Berlin";
// A Monday, 18:00 to 19:30 in Berlin
const lesson: EventTime = {
  allDay: false,
  startsAt: "2027-03-22T17:00:00Z",
  endsAt: "2027-03-22T18:30:00Z",
  timeZone,
};
const weekly = { rules: ["FREQ=WEEKLY"], additional: [], excluded: [] };
const starts = (now: string, replaced: string[]) =>
  listOccurrences({ time: lesson, recurrence: weekly }, replaced, {
    ...occurrenceWindow(now),
    timeZone,
  }).map(({ startsAt }) => startsAt);

test("the window reaches from 3 months back to 18 months ahead and moves once a day", () => {
  const window = { from: "2026-12-01T00:00:00Z", to: "2028-09-01T00:00:00Z" };
  expect(occurrenceWindow("2027-03-01T00:00:00Z")).toEqual(window);
  expect(occurrenceWindow("2027-03-01T23:59:59Z")).toEqual(window);
  expect(occurrenceWindow("2027-03-02T00:00:00Z").to).toBe("2028-09-02T00:00:00Z");
});

test("occurrences last as long as the event", () => {
  const window = { from: "2027-03-22T00:00:00Z", to: "2027-04-01T00:00:00Z", timeZone };

  expect(listOccurrences({ time: lesson, recurrence: weekly }, [], window)).toEqual([
    {
      startsAt: "2027-03-22T17:00:00Z",
      endsAt: "2027-03-22T18:30:00Z",
      startsOn: null,
      endsOn: null,
    },
    {
      startsAt: "2027-03-29T16:00:00Z",
      endsAt: "2027-03-29T17:30:00Z",
      startsOn: null,
      endsOn: null,
    },
  ]);
});

test("all-day occurrences have days, and midnight in the event's time zone", () => {
  const window = { from: "2027-03-01T00:00:00Z", to: "2027-04-01T00:00:00Z", timeZone };
  const time: EventTime = { allDay: true, startsOn: "2027-03-27", endsOn: "2027-03-29" };

  expect(listOccurrences({ time, recurrence: null }, [], window)).toEqual([
    {
      startsAt: "2027-03-26T23:00:00Z",
      // The clocks go forward on 28 March.
      endsAt: "2027-03-28T22:00:00Z",
      startsOn: "2027-03-27",
      endsOn: "2027-03-29",
    },
  ]);
});

test("a date that was moved does not come back when the window reaches it", () => {
  // The window ends between the new date, Friday 22 September 2028, and the original Monday.
  const monday = "2028-09-25T16:00:00Z";
  const before = starts("2027-03-24T12:00:00Z", [monday]);
  const after = starts("2027-03-27T12:00:00Z", [monday]);

  expect(before.at(-1)).toBe("2028-09-18T16:00:00Z");
  expect(after).toEqual(before);
  expect(starts("2027-03-27T12:00:00Z", [])).toContain(monday);
});

test("a replaced date can also be given as a day", () => {
  expect(starts("2027-03-27T12:00:00Z", ["2028-09-25"])).not.toContain("2028-09-25T16:00:00Z");
});
