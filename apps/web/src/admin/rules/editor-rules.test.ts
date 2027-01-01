import type { RuleSet } from "@calmeleon/core/rules";
import { expect, test } from "vitest";

import {
  checkRules,
  fromRuleSet,
  newChange,
  newRule,
  sections,
  toDocument,
} from "./editor-rules.ts";

const title = { title: { contains: "a" } };

/** Uses every kind of rule and every way to write its parts. */
const ruleSet: RuleSet = {
  version: 1,
  filter: [{ name: "Filter", when: title, action: "drop" }],
  transform: [
    {
      name: "Transform",
      when: { all: [title] },
      set: { url: { replace: "a", with: "" }, title: { replace: "b", with: "$1" } },
    },
  ],
  organiser: [
    { name: "Fixed", when: title, unit: "city/music" },
    { name: "Expression", when: title, unit: { expression: '"city"' } },
  ],
  duplicates: [
    { name: "Same", require: { uid: "equal", start: "equal" }, verdict: "merge" },
    {
      name: "Similar",
      require: {
        title: { similarity: 0.873, numbers: "equal" },
        location: { similarity: 0.8 },
        place: "equal",
      },
      verdict: "review",
    },
  ],
};
const units = ["city", "city/music"];
const check = (document: object) => checkRules(fromRuleSet(document as RuleSet, "r"), units);

test.each<RuleSet>([ruleSet, { version: 1 }, { version: 1, filter: [], duplicates: [] }])(
  "a rule set stays the same if nothing is changed",
  (original) => {
    const { document } = toDocument(fromRuleSet(original, "r"));
    expect(document).toEqual(original);
    expect(check(original).all).toEqual([]);
  },
);

test("finds the part of the editor that a problem belongs to", () => {
  const problems = check({
    version: 1,
    filter: [
      { name: "", when: title, action: "drop" },
      { name: "Good", when: title, action: "drop" },
      { name: "Pattern", when: { any: [title, { url: { matches: "(" } }] }, action: "drop" },
      { name: "Empty", when: { any: [title, { all: [] }] }, action: "drop" },
    ],
    transform: [{ name: "Transform", when: title, set: { url: { replace: "", with: "" } } }],
    organiser: [
      { name: "Unit", when: title, unit: "village" },
      { name: "Unit", when: title, unit: { expression: "titel" } },
    ],
    duplicates: [
      { name: "Numbers", require: { title: { similarity: 0.9 } }, verdict: "merge" },
      { name: "Nothing", require: {}, verdict: "merge" },
    ],
  });
  expect(
    Array.from(problems.byTarget, ([target, found]) => [target, ...found.map(({ code }) => code)]),
  ).toEqual(
    expect.arrayContaining([
      ["r-filter-0:name", "empty"],
      ["r-filter-2.when.1", "invalid-pattern"],
      ["r-filter-3.when.1", "empty"],
      ["r-transform-0.set.0", "empty"],
      ["r-organiser-1:unit", "expression-unknown-field"],
      ["r-duplicates-0:require", "numbers-required"],
      ["r-duplicates-1:require", "empty"],
    ]),
  );
  expect(problems.faultyRules).not.toContain("r-filter-1");
  expect(problems.faultyRules).toContain("r-filter-2");
  expect(problems.byTarget.get("r-organiser-1:unit")).toMatchObject([{ part: "titel" }]);
});

test("units that do not exist are found once the rest is right", () => {
  const organiser = [{ name: "Unit", when: title, unit: "village" }];
  expect(check({ version: 1, organiser }).byTarget.get("r-organiser-0:unit")).toMatchObject([
    { code: "unknown-unit" },
  ]);
});

test("a problem of a whole section is a general one", () => {
  const filter = Array.from({ length: 501 }, () => ({ name: "x", when: title, action: "drop" }));
  const { general, faultyRules } = check({ version: 1, filter });
  expect(general).toMatchObject([{ code: "too-long", path: ["filter"] }]);
  expect(faultyRules.size).toBe(0);
});

test.each(sections)("a new rule for %s only lacks what nobody can guess", (section) => {
  const empty = fromRuleSet({ version: 1 }, "r");
  const rule = newRule(section, "n1", "New");
  const { all } = checkRules({ ...empty, rules: { ...empty.rules, [section]: [rule] } }, units);
  expect(all.filter(({ code }) => code !== "empty" && code !== "missing")).toEqual([]);
  expect(all.length > 0).toBe(section !== "duplicates");
});

test("each field is changed by at most one replacement", () => {
  const first = newChange("1", [])!;
  expect(newChange("2", [first])?.field).not.toBe(first.field);
  const all = [first];
  for (let change = newChange("x", all); change; change = newChange("x", all)) all.push(change);
  expect(new Set(all.map(({ field }) => field)).size).toBe(all.length);
});
