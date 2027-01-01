import { expect, test } from "vitest";

import { correctionValues } from "./correction-values.ts";

const timed = {
  allDay: false,
  startsAt: "2027-04-01T17:00:00Z",
  endsAt: "2027-04-01T19:00:00Z",
  timeZone: "Europe/Berlin",
};
const days = { allDay: true, startsOn: "2027-04-01", endsOn: "2027-04-02", timeZone: "+02:00" };

test.each([
  [{}],
  [{ title: "Concert", description: null, location: null, url: null, organizerName: null }],
  [{ url: "https://example.org/concert", categories: [], unitId: null }],
  [{ time: timed }],
  [{ time: { ...timed, endsAt: timed.startsAt } }],
  [{ time: days }],
  [{ status: "cancelled", visibility: "private" }],
])("accepts %j", (values) => {
  expect(correctionValues.parse(values)).toEqual(values);
});

test.each([
  [{ title: null }],
  [{ title: "  " }],
  [{ title: "x".repeat(501) }],
  [{ location: "a\0b" }],
  [{ url: "javascript:alert(1)" }],
  [{ organizerName: "somebody@example.org" }],
  [{ time: { ...timed, endsAt: "2027-04-01T16:00:00Z" } }],
  [{ time: { ...timed, timeZone: "Europe/Nowhere" } }],
  [{ time: { ...days, endsOn: days.startsOn } }],
  [{ time: { ...days, startsOn: "2027-02-30" } }],
  [{ visibility: "public" }],
  [{ unitId: "music" }],
  [{ recurrence: null }],
])("refuses %j", (values) => {
  expect(correctionValues.safeParse(values).success).toBe(false);
});

test("trims texts and drops repeated categories", () => {
  expect(correctionValues.parse({ title: " A ", categories: ["Music", "Music "] })).toEqual({
    title: "A",
    categories: ["Music"],
  });
});
