import { expect, test } from "vitest";

import { findSimilarPairs, type PlacedEvent } from "./similar-pairs.ts";

/** A vector of length 1 whose similarity to `at(0)` is the cosine of the angle. */
const at = (angle: number) => Float32Array.from([Math.cos(angle), Math.sin(angle)]);
const event = (angle: number, ...sources: string[]): PlacedEvent => ({
  vector: at(angle),
  sources,
});

function find(slots: string[][], events: Record<string, PlacedEvent>) {
  const calculation = findSimilarPairs(slots, new Map(Object.entries(events)));
  for (;;) {
    const step = calculation.next();
    if (step.done) return step.value;
  }
}
const names = (...input: Parameters<typeof find>) =>
  find(...input).map(({ firstId, secondId }) => firstId + secondId);

test("finds pairs from the limit on, the most similar first", () => {
  const limit = Math.acos(0.88);
  const events = {
    a: event(0, "one"),
    b: event(limit - 0.001, "two"),
    c: event(-limit - 0.001, "three"),
    d: event(0.1, "four"),
  };
  expect(names([["d", "c", "b", "a"]], events)).toEqual(["ad", "bd", "ab"]);
  expect(find([["a", "b"]], events)).toEqual([
    { firstId: "a", secondId: "b", similarity: expect.closeTo(0.88, 2) as number },
  ]);
});

test("compares only events of different sources with a common start", () => {
  const events = { a: event(0, "one"), b: event(0, "two"), c: event(0, "two", "three") };
  expect(names([["a", "b", "c", "without a vector"]], events)).toEqual(["ab", "ac"]);
  expect(names([["a"], ["b", "c"]], events)).toEqual([]);
});

test("names a pair once, however many starts it shares", () => {
  const events = { a: event(0, "one"), b: event(0, "two") };
  expect(
    names(
      [
        ["a", "b"],
        ["b", "a"],
      ],
      events,
    ),
  ).toEqual(["ab"]);
});

test("names at most three pairs for an event", () => {
  const events = Object.fromEntries(
    ["a", "b", "c", "d", "e", "f"].map((id, index) => [id, event(index / 100, id)]),
  );
  const pairs = names([Object.keys(events)], events);
  for (const id of Object.keys(events)) {
    expect(pairs.filter((pair) => pair.includes(id)).length).toBeLessThanOrEqual(3);
  }
  expect(pairs).toContain("ab");
});
