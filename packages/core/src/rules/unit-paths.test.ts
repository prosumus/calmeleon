import { expect, test } from "vitest";

import { unitPaths } from "./unit-paths.ts";

test("names units by their slugs from the root, in any order", () => {
  const paths = unitPaths([
    { id: "3", slug: "jazz", parentId: "2" },
    { id: "1", slug: "example-org", parentId: null },
    { id: "2", slug: "music", parentId: "1" },
  ]);
  expect(Object.fromEntries(paths)).toEqual({
    "example-org": "1",
    "example-org/music": "2",
    "example-org/music/jazz": "3",
  });
});

test("refuses an incomplete tree", () => {
  expect(() => unitPaths([{ id: "2", slug: "music", parentId: "1" }])).toThrow(/missing/);
});
