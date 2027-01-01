import { expect, test } from "vitest";

import { eventListPath, readEventListQuery } from "./event-query.ts";

test.each([
  [{}, { q: "", show: "upcoming", page: 1 }, ""],
  [
    { q: " Chor & Co ", show: "all", page: "3" },
    { q: "Chor & Co", show: "all", page: 3 },
    "?q=Chor+%26+Co&show=all&page=3",
  ],
  [{ q: ["a", "b"], show: "x", page: "-1" }, { q: "", show: "upcoming", page: 1 }, ""],
])("reads and writes %j", (parameters, query, search) => {
  expect(readEventListQuery(parameters)).toEqual(query);
  expect(eventListPath(readEventListQuery(parameters))).toBe(`/admin/events${search}`);
});
