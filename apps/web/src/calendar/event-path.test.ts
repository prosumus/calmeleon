import { expect, test } from "vitest";

import { chooseOccurrence, eventPath } from "./event-path.ts";

const weeks = ["2027-03-02", "2027-03-09", "2027-03-16"].map((day) => ({
  startsAt: `${day}T18:00:00Z`,
  endsAt: `${day}T20:00:00Z`,
}));
const start = (date: string | undefined, now: string) =>
  chooseOccurrence(weeks, date, new Date(now))?.startsAt;

test("the page of an event names the date that was chosen", () => {
  expect(eventPath("1")).toBe("/events/1");
  const { searchParams } = new URL(eventPath("1", weeks[1]), "https://example.org");
  expect(start(searchParams.get("date")!, "2027-01-01T00:00:00Z")).toBe(weeks[1]!.startsAt);
});

test("without a known date it is the next one, and at the end the last one", () => {
  expect(start(undefined, "2027-03-09T19:00:00Z")).toBe(weeks[1]!.startsAt);
  expect(start("nonsense", "2027-03-09T21:00:00Z")).toBe(weeks[2]!.startsAt);
  expect(start(undefined, "2027-04-01T00:00:00Z")).toBe(weeks[2]!.startsAt);
  expect(chooseOccurrence([], undefined, new Date())).toBeUndefined();
});
