import { expect, test } from "vitest";

import { averageOf } from "./embedder.ts";

test("the vector of a text is the average of its tokens, with length 1", () => {
  // Two tokens with three values each: (1, 0, 2) and (5, 0, 6).
  const vector = averageOf(Float32Array.of(1, 0, 2, 5, 0, 6), 2);

  expect([...vector]).toEqual([expect.closeTo(0.6), 0, expect.closeTo(0.8)]);
});
