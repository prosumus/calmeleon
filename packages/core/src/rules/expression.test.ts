import { describe, expect, test } from "vitest";

import { sourceEvent } from "../../test/source-event.ts";
import { expressionVariables } from "./event-fields.ts";
import { compileExpression, ExpressionError, ExpressionFailure } from "./expression.ts";

const variables = (changes = {}, source = "city-feed") =>
  expressionVariables({ event: sourceEvent(changes), source });
const holds = (expression: string, changes = {}) =>
  compileExpression(expression, "bool").evaluate(variables(changes));

function problem(expression: string, type: "bool" | "string" = "bool") {
  try {
    compileExpression(expression, type);
  } catch (error) {
    if (error instanceof ExpressionError) return { code: error.code, range: error.range };
    throw error;
  }
  return null;
}

test.each([
  'title.startsWith("Konzert") && categories.exists(c, c == "Jazz")',
  'title.matchesPattern("^K[a-z]+") && !title.matchesPattern("^k")',
  'title.matchesPattern("(?i)^k")',
  'organizer == "Kulturamt" && organizerAddress == "kultur@example.org"',
  'source == "city-feed" && "Jazz" in categories',
  'title.split(" ")[1].lowerAscii() == "im" && title.size() > 5 && size(categories) == 2',
  'categories.filter(c, c.contains("a")).size() == 1 && categories.all(c, c != "")',
  'categories.exists_one(c, c == "Jazz")',
  'url == "" && location == "" && contact == "" && description == ""',
])("%s holds", (expression) => {
  const event = {
    title: "Konzert im Park",
    organizer: { name: "Kulturamt", address: "mailto:kultur@example.org" },
    categories: ["Jazz", "Musik"],
  };
  expect(holds(expression, event)).toBe(true);
});

test("missing fields are empty", () => {
  expect(
    holds('title == "" && organizer == "" && organizerAddress == "" && categories == []', {
      title: null,
    }),
  ).toBe(true);
});

test("gives a text when asked to", () => {
  const expression = compileExpression('title == "A" ? "org/a" : "org/b"', "string");
  expect(expression.evaluate(variables({ title: "A" }))).toBe("org/a");
  expect(expression.evaluate(variables({ title: "B" }))).toBe("org/b");
});

test.each([
  ["title ==", "expression-syntax", { start: 8, end: 8 }],
  ['title.matchesPattern("(")', "expression-syntax", { start: 21, end: 24 }],
  ['true && titel == "A"', "expression-unknown-field", { start: 8, end: 13 }],
  ["title == 1", "expression-type", { start: 0, end: 10 }],
  ["title.contains(1)", "expression-type", { start: 0, end: 17 }],
  ["title.matchesPattern()", "expression-type", { start: 0, end: 22 }],
  ["title", "expression-result", { start: 0, end: 5 }],
  ['title.matches("a")', "expression-not-allowed", { start: 0, end: 18 }],
  ["property(title) == title", "expression-not-allowed", { start: 9, end: 14 }],
  ['property("ATTENDEE") == title', "expression-not-allowed", { start: 9, end: 19 }],
  ["title.matchesPattern(location)", "expression-not-allowed", { start: 21, end: 29 }],
])("refuses %s", (expression, code, range) => {
  expect(problem(expression)).toEqual({ code, range });
});

test("refuses a condition where a text is needed", () => {
  expect(problem('title == "A"', "string")?.code).toBe("expression-result");
});

test.each([
  "dyn(title) == 1",
  'timestamp("2027-01-01T00:00:00Z") == timestamp(0)',
  "has(title.a)",
  'categories.map(c, c + c)[0] == "a"',
  'categories.join(categories.join(title)) == ""',
  'cel.bind(a, title + title, a == "")',
  '["a"].exists(c, c == "a")',
  'title.split("").all(c, c == "a")',
  "categories.exists(c, categories.exists(d, d == c))",
  "categories.filter(c, true).exists(c, true)",
])("does not allow %s", (expression) => {
  expect(problem(expression)?.code).toBe("expression-not-allowed");
});

test("limits size and depth", () => {
  const repeat = (count: number) => Array(count).fill('title == "a"').join(" || ");
  expect(problem(repeat(40))).toBeNull();
  expect(problem(repeat(60))?.code).toBe("expression-too-large");
  expect(problem(`${"(".repeat(9)}true${")".repeat(9)}`)).toBeNull();
  expect(problem(`${"(".repeat(11)}true${")".repeat(11)}`)?.code).toBe("expression-too-large");
});

describe("at run time", () => {
  test("a failure is told apart from false", () => {
    expect(() => holds('categories[0] == "a"')).toThrow(ExpressionFailure);
    expect(holds('categories[0] == "a"', { categories: ["a"] })).toBe(true);
  });

  test("events that are too large fail", () => {
    const many = { categories: Array<string>(101).fill("a") };
    expect(() => holds("true", many)).toThrow(ExpressionFailure);
    expect(() => holds("true", { title: "a".repeat(100_001) })).toThrow(ExpressionFailure);
  });

  test("properties that are too large together fail", () => {
    const expression = compileExpression(
      'categories.exists(c, property("X-SCRATCH").contains("b"))',
      "bool",
    );
    const properties = { "X-SCRATCH": ["a".repeat(40_000)] };
    const input = (count: number) =>
      variables({ properties, categories: Array<string>(count).fill("a") });
    expect(() => expression.evaluate(input(3))).toThrow(/too much text/);
    expect(expression.evaluate(input(2))).toBe(false);
  });

  test("patterns stop when they have read too much text", () => {
    const expression = compileExpression(
      'categories.exists(c, description.matchesPattern("x"))',
      "bool",
    );
    const input = (categories: number) =>
      variables({
        description: "a".repeat(20_000),
        categories: Array<string>(categories).fill("a"),
      });
    expect(() => expression.evaluate(input(100))).toThrow(/too much text/);
    // The next run starts afresh.
    expect(expression.evaluate(input(20))).toBe(false);
  });

  test("the most expensive expression ends soon", () => {
    const calls = Array(30).fill('description.contains(c + "b")').join(" || ");
    const expression = compileExpression(`categories.exists(c, ${calls})`, "bool");
    const input = variables({
      description: "a".repeat(90_000),
      categories: Array<string>(100).fill("a".repeat(50)),
    });
    const start = Date.now();
    expect(expression.evaluate(input)).toBe(false);
    expect(Date.now() - start).toBeLessThan(3_000);
  });
});
