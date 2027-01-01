import * as fc from "fast-check";
import { describe, expect, test } from "vitest";

import { conditionFields } from "./event-fields.ts";
import type { Condition, RuleSet } from "./rule-set.ts";
import { formatRuleSetYaml, parseRuleSetYaml } from "./yaml.ts";

const context = { units: ["example-org/economics", "example-org"] };
const problems = (text: string) => {
  const result = parseRuleSetYaml(text, context);
  if (result.ok) return [];
  return result.problems.map(({ code, position }) => [code, position?.line, position?.column]);
};

const example = String.raw`version: 1
filter:
  - name: Drop internal meetings
    when: { any: [{ title: { containsWord: intern } }, { categories: { equals: "Internal" } }] }
    action: drop
transform:
  - name: Remove source prefix from title
    when: { source: { equals: city-library } }
    set: { title: { replace: "^Library: ", with: "" } }
organiser:
  - name: Economics department
    when:
      any:
        - organizer: { matches: "economics|department 3" }
        - location: { contains: "Building C" }
    unit: example-org/economics
duplicates:
  - name: Same UID and start
    require: { uid: equal, start: equal }
    verdict: merge
`;

test("reads a rule set", () => {
  const result = parseRuleSetYaml(example, context);
  expect(result).toMatchObject({ ok: true, ruleSet: { version: 1 } });
  expect(result.ok && result.ruleSet.organiser?.[0]?.unit).toBe("example-org/economics");
});

describe("names the line and column", () => {
  test.each([
    ["of a syntax error", "version: 1\nfilter: [", ["yaml", 2, 10]],
    ["of a key that stands twice", "version: 1\nversion: 1", ["yaml", 2, 1]],
    ["of an unknown key", "version: 1\nfilters: []", ["unknown-key", 2, 1]],
    ["of a wrong value", "version: 1\nfilter:\n  - name: 5", ["wrong-type", 3, 11]],
    ["around a missing value", "version: 1\nfilter:\n  - name: A", ["missing", 3, 5]],
    ["of an empty text", "", ["wrong-type", 1, 1]],
    [
      "inside a condition",
      example.replace("economics|department 3", "("),
      ["invalid-pattern", 14, 33],
    ],
    [
      "of an unknown unit",
      example.replace("example-org/economics", "example-org/art"),
      ["unknown-unit", 16, 11],
    ],
  ])("%s", (_name, text, expected) => {
    expect(problems(text)).toContainEqual(expected);
  });
});

test("refuses aliases, endless nesting and huge files", () => {
  expect(problems("version: &v 1\nfilter: *v")).toEqual([["yaml", undefined, undefined]]);
  expect(problems("[".repeat(50_000))).toContainEqual(["yaml", 1, expect.any(Number)]);
  expect(problems("#".repeat(1_000_001))).toEqual([["too-long", undefined, undefined]]);
});

test("writes the sections in the order in which they apply", () => {
  const yaml = formatRuleSetYaml({ duplicates: [], organiser: [], filter: [], version: 1 });
  expect(yaml).toBe("version: 1\nfilter: []\norganiser: []\nduplicates: []\n");
});

test("writes what it can read again without loss", async () => {
  const text = fc.string({ minLength: 1, maxLength: 20, unit: "grapheme" });
  const field = fc.constantFrom(...conditionFields);
  const comparison = fc.oneof(
    fc.record({ contains: text }),
    fc.record({ equals: text }),
    fc.record({ exists: fc.boolean() }),
  );
  const { condition } = fc.letrec<{ condition: Condition }>((tie) => ({
    condition: fc.oneof(
      { maxDepth: 4 },
      fc.dictionary(field, comparison, { minKeys: 1, noNullPrototype: true }),
      fc.record({ all: fc.array(tie("condition"), { minLength: 1, maxLength: 3 }) }),
      fc.record({ any: fc.array(tie("condition"), { minLength: 1, maxLength: 3 }) }),
      fc.record({ not: tie("condition") }),
    ),
  }));
  const ruleSet: fc.Arbitrary<RuleSet> = fc.record({
    version: fc.constant(1),
    organiser: fc.array(
      fc.record({ name: text, when: condition, unit: fc.constantFrom(...context.units) }),
      { maxLength: 3 },
    ),
  });

  await fc.assert(
    fc.property(ruleSet, (original) => {
      const result = parseRuleSetYaml(formatRuleSetYaml(original), context);
      expect(result).toEqual({ ok: true, ruleSet: original });
    }),
  );
});

test("writes an object that is used twice without an alias", () => {
  const when = { title: { exists: true } };
  const rule = { name: "A", when, action: "drop" as const };
  const yaml = formatRuleSetYaml({ version: 1, filter: [rule, rule] });
  expect(problems(yaml)).toEqual([]);
});
