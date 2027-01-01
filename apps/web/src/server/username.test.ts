import { expect, test } from "vitest";

import { isUsername } from "./username.ts";

test.each(["admin", "Ada", "ada.lovelace", "a-1_b", "x".repeat(30)])("%o is allowed", (name) => {
  expect(isUsername(name)).toBe(true);
});

test.each(["", "ab", ".ada", "ada lovelace", "jürgen", "ada@example.org", "x".repeat(31)])(
  "%o is refused",
  (name) => {
    expect(isUsername(name)).toBe(false);
  },
);
