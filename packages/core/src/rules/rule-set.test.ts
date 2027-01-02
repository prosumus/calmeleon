import { describe, expect, test } from "vitest";

import { parseRuleSet } from "./rule-set.ts";

const units = ["example-org", "example-org/music"];
const problems = (document: unknown) => {
  const result = parseRuleSet(document, { units });
  return result.ok ? [] : result.problems.map(({ code, path }) => [code, path.join(".")]);
};
const withCondition = (when: unknown) => ({
  version: 1,
  filter: [{ name: "Rule", when, action: "drop" }],
});
const withUnit = (unit: unknown) => ({
  version: 1,
  organiser: [{ name: "Rule", when: { title: { exists: true } }, unit }],
});
const withDuplicates = (require: unknown, verdict = "merge") => ({
  version: 1,
  duplicates: [{ name: "Rule", require, verdict }],
});
const nested = (levels: number) => {
  let when: unknown = { title: { exists: true } };
  for (let level = 0; level < levels; level++) when = { not: when };
  return when;
};

test("places are compared only as equal", () => {
  expect(problems(withDuplicates({ place: "equal" }))).toEqual([]);
  expect(problems(withDuplicates({ place: { similarity: 0.9 } }))).toHaveLength(1);
});

test("returns a valid document as it was given", () => {
  const document = {
    version: 1,
    filter: [
      {
        name: "Internal",
        when: { any: [{ title: { containsWord: "intern" } }, { not: { url: { exists: false } } }] },
        action: "drop",
      },
    ],
    transform: [
      { name: "Prefix", when: nested(3), set: { title: { replace: "^Library: ", with: "" } } },
    ],
    organiser: [
      {
        name: "Music",
        when: { source: { equals: "city" }, expression: undefined },
        unit: "example-org/music",
      },
      {
        name: "Expression",
        when: { expression: 'title == "A"' },
        unit: { expression: '"example-" + "org"' },
      },
    ],
    duplicates: [
      {
        name: "Similar",
        require: {
          uid: "equal",
          start: "equal",
          location: { similarity: 0.8 },
          title: { similarity: 0.9, numbers: "equal" },
        },
        verdict: "merge",
      },
    ],
  };
  delete (document.organiser[0]?.when as Record<string, unknown>).expression;

  expect(parseRuleSet(document, { units })).toEqual({ ok: true, ruleSet: document });
  expect(parseRuleSet({ version: 1 }, { units })).toEqual({ ok: true, ruleSet: { version: 1 } });
});

test.each<[string, unknown, [string, string][]]>([
  ["nothing", undefined, [["missing", ""]]],
  ["a text", "rules", [["wrong-type", ""]]],
  ["no version", {}, [["missing", "version"]]],
  ["another version", { version: 2 }, [["invalid-value", "version"]]],
  ["an unknown section", { version: 1, filters: [] }, [["unknown-key", "filters"]]],
  ["__proto__", JSON.parse('{"version":1,"__proto__":{}}'), [["unknown-key", "__proto__"]]],
  ["a section that is no list", { version: 1, filter: {} }, [["wrong-type", "filter"]]],
  [
    "an incomplete rule",
    { version: 1, filter: [{ name: "", when: { title: { exists: true } } }] },
    [
      ["empty", "filter.0.name"],
      ["missing", "filter.0.action"],
    ],
  ],
  [
    "too many rules",
    { version: 1, filter: Array(501).fill(withCondition(nested(0)).filter[0]) },
    [["too-long", "filter"]],
  ],
  [
    "a transform rule that changes nothing",
    { version: 1, transform: [{ name: "Rule", when: nested(0), set: {} }] },
    [["empty", "transform.0.set"]],
  ],
  [
    "a transform rule for the source",
    {
      version: 1,
      transform: [{ name: "Rule", when: nested(0), set: { source: { replace: "a", with: "b" } } }],
    },
    [["unknown-key", "transform.0.set.source"]],
  ],
])("refuses %s", (_name, document, expected) => {
  expect(problems(document)).toEqual(expected);
});

test.each<[string, unknown, string, string]>([
  ["is empty", {}, "condition-shape", ""],
  ["has an unknown field", { titel: { equals: "a" } }, "unknown-key", ".titel"],
  ["has an unknown operator", { title: { is: "a" } }, "unknown-key", ".title.is"],
  ["has no operator", { title: {} }, "operator-count", ".title"],
  ["has two operators", { title: { equals: "a", matches: "b" } }, "operator-count", ".title"],
  ["compares with nothing", { title: { equals: "" } }, "empty", ".title.equals"],
  ["compares with a number", { title: { equals: 5 } }, "wrong-type", ".title.equals"],
  ["has an invalid pattern", { title: { matches: "(" } }, "invalid-pattern", ".title.matches"],
  ["has a lookahead", { title: { matches: "a(?=b)" } }, "invalid-pattern", ".title.matches"],
  ["names no property", { property: { equals: "a" } }, "missing", ".property.name"],
  [
    "names participants",
    { property: { name: "attendee", equals: "a" } },
    "property-name",
    ".property.name",
  ],
  [
    "names something else",
    { property: { name: "X SCRATCH", equals: "a" } },
    "property-name",
    ".property.name",
  ],
  ["only names a property", { property: { name: "X-A" } }, "operator-count", ".property"],
  ["has an empty group", { any: [] }, "empty", ".any"],
  ["mixes group and field", { any: [nested(0)], url: { exists: true } }, "condition-shape", ""],
  ["has a faulty entry", { all: [nested(0), { not: {} }] }, "condition-shape", ".all.1.not"],
  ["is nested too deeply", nested(60), "too-deep", ".not".repeat(47)],
  ["has an unknown name", { expression: "a == 1" }, "expression-unknown-field", ".expression"],
  ["has a text as expression", { expression: "title" }, "expression-result", ".expression"],
])("refuses a condition that %s", (_name, when, code, path) => {
  expect(problems(withCondition(when))).toEqual([[code, `filter.0.when${path}`]]);
});

test("survives a document that is nested without end", () => {
  let document: unknown = [];
  for (let level = 0; level < 100_000; level++) document = [document];
  expect(problems(document)).toMatchObject([["too-deep", expect.any(String)]]);
});

test("tells which part of an expression is wrong", () => {
  const result = parseRuleSet(withCondition({ expression: 'titel == "a"' }), { units });
  expect(result).toMatchObject({
    ok: false,
    problems: [{ message: "Unknown variable: titel", range: { start: 0, end: 5 } }],
  });
});

test.each<[unknown, string, string]>([
  ["example-org/sport", "unknown-unit", ""],
  ["Example Org", "invalid-value", ""],
  ["", "empty", ""],
  [5, "wrong-type", ""],
  [undefined, "missing", ""],
  [{}, "missing", ".expression"],
  [{ expression: "true" }, "expression-result", ".expression"],
])("refuses the unit %j", (unit, code, path) => {
  expect(problems(withUnit(unit))).toContainEqual([code, `organiser.0.unit${path}`]);
});

describe("duplicate rules", () => {
  const similar = { similarity: 0.9 };

  test("that merge similar titles need equal numbers", () => {
    expect(problems(withDuplicates({ title: similar }))).toEqual([
      ["numbers-required", "duplicates.0.require.title"],
    ]);
    expect(problems(withDuplicates({ title: similar }, "review"))).toEqual([]);
    expect(problems(withDuplicates({ title: "equal" }))).toEqual([]);
  });

  test.each<[string, unknown, string, string]>([
    ["compares nothing", {}, "empty", ""],
    ["compares similar times", { start: similar }, "invalid-value", ".start"],
    [
      "asks for more than equal",
      { title: { similarity: 2 } },
      "invalid-value",
      ".title.similarity",
    ],
    ["asks for nothing", { title: { similarity: 0 } }, "invalid-value", ".title.similarity"],
    ["has an unknown comparison", { title: "same" }, "wrong-type", ".title"],
  ])("are refused if one %s", (_name, require, code, path) => {
    expect(problems(withDuplicates(require, "review"))).toEqual([
      [code, `duplicates.0.require${path}`],
    ]);
  });
});
