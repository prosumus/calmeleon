import { describe, expect, test } from "vitest";

import { eventFilterSchema, filterClauses, filterKeys, MAX_FILTER_VALUES } from "./event-filter.ts";

const id = "0b2f7d5e-6a55-4d0c-9a53-0d9a5e0f6b11";

describe("a stored filter", () => {
  test("can use every field, also to exclude", () => {
    const filter = {
      unit: [id],
      category: ["Jazz", "Blues"],
      source: [id],
      place: [id],
      location: ["Hall"],
      q: ["concert"],
      "-unit": [id],
      "-category": ["Internal"],
      "-source": [id],
      "-place": [id],
      "-location": ["online"],
      "-q": ["cancelled"],
    };
    expect(Object.keys(filter)).toEqual(filterKeys);
    expect(eventFilterSchema.parse(filter)).toEqual(filter);
    expect(eventFilterSchema.parse({})).toEqual({});
  });

  test("loses spaces around a value", () => {
    expect(eventFilterSchema.parse({ category: [" Jazz "] })).toEqual({ category: ["Jazz"] });
  });

  test.each([
    ["an unknown field", { colour: ["red"] }],
    ["an unknown field that excludes", { "-colour": ["red"] }],
    ["no value", { category: [] }],
    ["an empty value, which would match everything", { q: [" "] }],
    ["a single text", { q: "concert" }],
    ["the path of a unit", { unit: ["example-org/music"] }],
    ["the name of a source", { "-source": ["city-feed"] }],
    ["a very long value", { q: ["x".repeat(201)] }],
    ["too many values", { q: Array.from({ length: MAX_FILTER_VALUES + 1 }, String) }],
  ])("is refused with %s", (_name, filter) => {
    expect(eventFilterSchema.safeParse(filter).success).toBe(false);
  });
});

test("several filters become one list of clauses", () => {
  expect(
    filterClauses([{ category: ["Jazz"], "-q": ["x", "y"] }, {}, { category: ["Blues"] }]),
  ).toEqual([
    { field: "category", exclude: false, values: ["Jazz"] },
    { field: "q", exclude: true, values: ["x", "y"] },
    { field: "category", exclude: false, values: ["Blues"] },
  ]);
});
