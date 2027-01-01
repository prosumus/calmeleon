import { expect, test } from "vitest";

import { assignEventIds, type KnownPublished } from "./assign-ids.ts";

const known = (
  id: string,
  originId: string | null,
  sourceEventIds: string,
  day = 1,
): KnownPublished => ({
  id,
  originId,
  sourceEventIds: [...sourceEventIds],
  createdAt: new Date(Date.UTC(2027, 0, day)),
});
/** Every letter is a source event. */
const assign = (derived: string[], events: KnownPublished[]) =>
  assignEventIds(
    derived.map((ids) => ({ sourceEventIds: [...ids] })),
    events,
  );

test("new events have no ID yet", () => {
  expect(assign(["a", "bc"], [])).toEqual([null, null]);
});

test("an event keeps its ID while one of its members remains", () => {
  expect(assign(["bd", "e"], [known("1", "a", "abc")])).toEqual(["1", null]);
});

test("of merged events the oldest stays", () => {
  expect(assign(["ab"], [known("2", "b", "b", 2), known("1", "a", "a", 1)])).toEqual(["1"]);
  expect(assign(["ab"], [known("2", "b", "b"), known("1", "a", "a")])).toEqual(["1"]);
});

test("a split event stays with the source event it was made for", () => {
  expect(assign(["bc", "a"], [known("1", "a", "abc")])).toEqual([null, "1"]);
});

test("a split event without that source event stays with most of its members", () => {
  expect(assign(["a", "bc"], [known("1", null, "abc")])).toEqual([null, "1"]);
});

test("undoing a merge brings back both IDs", () => {
  expect(assign(["a", "b"], [known("1", "a", "ab", 1), known("2", "b", "", 2)])).toEqual([
    "1",
    "2",
  ]);
});

test("an event that comes back gets its ID back, unless that is in use", () => {
  expect(assign(["a"], [known("1", "a", "")])).toEqual(["1"]);
  expect(assign(["a", "b"], [known("1", "a", "b")])).toEqual([null, "1"]);
});

test("an event whose source events are all gone is not given away", () => {
  expect(assign(["a"], [known("1", null, ""), known("2", "x", "x")])).toEqual([null]);
});
