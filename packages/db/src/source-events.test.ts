import { expect, test } from "vitest";

import { sourceEvent } from "../test/support/events.ts";
import { fromRow, toRow } from "./source-events.ts";

const stored = {
  id: "0b6f2f0e-7d4b-4c55-9d5f-0d1f4f1b7a10",
  removedAt: null,
  eventId: null,
  createdAt: new Date("2027-01-01T00:00:00Z"),
  updatedAt: new Date("2027-01-02T00:00:00Z"),
};
const delivered = { sourceId: "source", contentHash: "hash" };

test.each([
  ["an event", sourceEvent()],
  ["a changed occurrence", sourceEvent({ recurrenceId: "2027-04-04T16:00:00Z", recurrence: null })],
  [
    "an all-day event without details",
    sourceEvent({
      title: null,
      organizer: null,
      categories: [],
      time: { allDay: true, startsOn: "2027-05-01", endsOn: "2027-05-02" },
    }),
  ],
])("%s survives the way into a row and back", (_name, event) => {
  const { key, content } = toRow({ ...delivered, event });

  expect(fromRow({ ...stored, ...key, ...content })).toEqual({ ...stored, ...delivered, event });
});

test("a missing RECURRENCE-ID becomes an empty text, so that the unique key applies", () => {
  expect(toRow({ ...delivered, event: sourceEvent() }).key).toEqual({
    sourceId: "source",
    uid: "concert@example.org",
    recurrenceId: "",
  });
});

test("key and raw text are not stored twice", () => {
  const { data } = toRow({ ...delivered, event: sourceEvent() }).content;

  expect(data).not.toHaveProperty("uid");
  expect(data).not.toHaveProperty("recurrenceId");
  expect(data).not.toHaveProperty("raw");
});
