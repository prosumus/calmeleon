import { randomUUID } from "node:crypto";

import { describe, expect, test } from "vitest";

import { InvalidQueryError } from "../server/errors.ts";
import {
  decodeCursor,
  encodeCursor,
  eventQuerySchema,
  formatFilterQuery,
  parseFilterQuery,
  readParameters,
  toEventFilter,
} from "./event-query.ts";

const parse = (query: string) => parseFilterQuery(new URLSearchParams(query));

/** The problems that an action reports. */
function problemsOf(action: () => unknown) {
  try {
    action();
  } catch (error) {
    if (error instanceof InvalidQueryError) return error.problems;
    throw error;
  }
  return [];
}

describe("filter parameters", () => {
  test("can be repeated, and go back into the same address", () => {
    const query = parse("q=a%26b&unit=city&unit=sports&-category=Rock,+Pop");
    expect(query).toEqual({ unit: ["city", "sports"], q: ["a&b"], "-category": ["Rock, Pop"] });
    expect(formatFilterQuery(query)).toBe("unit=city&unit=sports&q=a%26b&-category=Rock%2C+Pop");
    expect(parse(formatFilterQuery(query))).toEqual(query);
    expect(formatFilterQuery(parse(""))).toBe("");
  });

  test("are all reported when they are wrong", () => {
    expect(problemsOf(() => parse("q=&colour=red&-source=x&__proto__=1"))).toEqual([
      { parameter: "q", code: "invalid-value" },
      { parameter: "colour", code: "unknown-parameter" },
      { parameter: "-source", code: "unknown-parameter" },
      { parameter: "__proto__", code: "unknown-parameter" },
    ]);
  });

  test("name units by their paths", () => {
    const [city, music, hall] = [randomUUID(), randomUUID(), randomUUID()];
    const units = [
      { id: city, slug: "city", parentId: null },
      { id: music, slug: "music", parentId: city },
    ];
    expect(
      toEventFilter(parse(`unit=city/music&-unit=city&q=x&place=${hall}`), units, [{ id: hall }]),
    ).toEqual({
      unit: [music],
      "-unit": [city],
      q: ["x"],
      place: [hall],
    });
    expect(problemsOf(() => toEventFilter(parse(`-place=${hall}`), units, []))).toEqual([
      { parameter: "-place", code: "unknown-value" },
    ]);
    expect(problemsOf(() => toEventFilter(parse("unit=city&unit=music"), units, []))).toEqual([
      { parameter: "unit", code: "unknown-value" },
    ]);
  });
});

test.each([
  ["2027-01-31", "2027-01-30T23:00:00.000Z"],
  ["2027-07-31", "2027-07-30T22:00:00.000Z"],
  ["2027-07-31T12:00:00+02:00", "2027-07-31T10:00:00.000Z"],
])("the time %s begins at %s", (from, expected) => {
  const query = eventQuerySchema.parse(readParameters(new URLSearchParams({ from })));
  expect(query).toEqual({ from: new Date(expected), limit: 50 });
});

describe("a cursor", () => {
  const position = { startsAt: "2027-03-01T18:00:00Z", eventId: randomUUID() };

  test("keeps its position", () => {
    expect(encodeCursor(position)).toMatch(/^[\w-]+$/);
    expect(decodeCursor(encodeCursor(position))).toEqual(position);
  });

  test.each([
    ["nonsense", "%%%"],
    ["other JSON", Buffer.from("{}").toString("base64url")],
    ["a wrong time", encodeCursor({ ...position, startsAt: "now" })],
    ["a wrong ID", encodeCursor({ ...position, eventId: "1" })],
  ])("is refused with %s", (_name, cursor) => {
    expect(problemsOf(() => decodeCursor(cursor))).toEqual([
      { parameter: "cursor", code: "invalid-value" },
    ]);
  });
});
