import { type Condition, conditionFields, parseRuleSet } from "@calmeleon/core/rules";
import * as fc from "fast-check";
import { describe, expect, test } from "vitest";

import {
  fromCondition,
  type Group,
  isGroup,
  type Line,
  newCondition,
  newLine,
  type Place,
  resetChangedLines,
  toCondition,
  typedLine,
} from "./conditions.ts";

const text = fc.string({ minLength: 1, maxLength: 10 });
const comparison = fc.oneof(
  ...["equals", "contains", "containsWord"].map((operator) => fc.record({ [operator]: text })),
  fc.record({ matches: fc.constantFrom("a|b", "^Kurs [0-9]+$") }),
  fc.record({ exists: fc.boolean() }),
);
const property = fc
  .tuple(fc.constantFrom("X-SCRATCH", "x-room", "PRIORITY"), comparison)
  .map(([name, operator]) => ({ name, ...operator }));
const fields = fc
  .uniqueArray(fc.constantFrom(...conditionFields, "property"), { minLength: 1, maxLength: 3 })
  .chain((names) =>
    fc.record(
      Object.fromEntries(names.map((name) => [name, name === "property" ? property : comparison])),
    ),
  );
/** Every condition that the document format allows. */
const condition = fc.letrec<{ node: Condition; list: Condition[] }>((tie) => ({
  list: fc.array(tie("node"), { minLength: 1, maxLength: 3 }),
  node: fc.oneof(
    { maxDepth: 4, withCrossShrink: true },
    fields as fc.Arbitrary<Condition>,
    fc.record({ expression: fc.constantFrom("title == organizer", "title != ''") }),
    fc.record({ all: tie("list") }),
    fc.record({ any: tie("list") }),
    fc.record({ not: tie("node") }),
  ),
})).node;

const lineAt = (group: Group, index: number) => group.rules[index] as Line;
const withLine = (group: Group, index: number, changes: Partial<Line>): Group => ({
  ...group,
  rules: group.rules.with(index, { ...lineAt(group, index), ...changes }),
});

test("every condition survives the way through the editor unchanged", async () => {
  await fc.assert(
    fc.property(condition, (when) => {
      const filter = [{ name: "x", when, action: "drop" }];
      expect(parseRuleSet({ version: 1, filter }, { units: [] }).ok).toBe(true);
      expect(toCondition(fromCondition(when, "x"))).toEqual(when);
    }),
  );
});

test("every line and group has its own ID", async () => {
  const idsOf = (node: Group | Line): string[] => [
    node.id,
    ...(isGroup(node) ? node.rules.flatMap(idsOf) : []),
  ];
  await fc.assert(
    fc.property(condition, (when) => {
      const ids = idsOf(fromCondition(when, "x"));
      expect(new Set(ids).size).toBe(ids.length);
    }),
  );
});

test("shows `not` with `any` as one group, and anything else below `not` in a group of its own", () => {
  const title = { title: { contains: "a" } };
  expect(fromCondition({ not: { any: [title, title] } }, "x")).toMatchObject({
    combinator: "none",
    rules: [{ field: "title" }, { field: "title" }],
  });
  expect(fromCondition({ not: { all: [title, title] } }, "x")).toMatchObject({
    combinator: "none",
    rules: [{ combinator: "all", rules: [{ field: "title" }, { field: "title" }] }],
  });
});

describe("edited conditions", () => {
  const line = (id: string, changes: Partial<Line> = {}) => ({
    ...newLine(id),
    value: "a",
    ...changes,
  });

  test("become a list as soon as the short form does not fit any more", () => {
    const single = { ...newCondition("x"), rules: [line("1")] };
    expect(toCondition(single)).toEqual({ title: { contains: "a" } });
    expect(toCondition({ ...single, rules: [line("1"), line("2")] })).toEqual({
      all: [{ title: { contains: "a" } }, { title: { contains: "a" } }],
    });

    const several = fromCondition({ title: { equals: "a" }, url: { exists: false } }, "x");
    expect(toCondition(withLine(several, 1, { field: "title" }))).toEqual({
      all: [{ title: { equals: "a" } }, { title: { exists: false } }],
    });
    expect(toCondition({ ...several, combinator: "none" })).toEqual({
      not: { any: [{ title: { equals: "a" } }, { url: { exists: false } }] },
    });
  });

  test("report where each line is in the document", () => {
    const places: Place[] = [];
    const group: Group = {
      id: "x",
      combinator: "none",
      rules: [line("1"), fromCondition({ title: { equals: "a" }, url: { exists: true } }, "2")],
    };
    toCondition(group, ["when"], places);
    expect(places).toEqual(
      expect.arrayContaining([
        { path: ["when"], target: "x" },
        { path: ["when", "not", "any", 0], target: "1" },
        { path: ["when", "not", "any", 1, "url"], target: "2.1" },
      ]),
    );
  });

  test("keep operator and text between text fields, but not for a source or an expression", () => {
    const before: Group = {
      id: "x",
      combinator: "all",
      rules: [line("1", { operator: "matches" })],
    };
    const changedTo = (field: Line["field"]) =>
      lineAt(resetChangedLines(before, withLine(before, 0, { field })), 0);
    expect(changedTo("location")).toMatchObject({ operator: "matches", value: "a" });
    expect(changedTo("source")).toMatchObject({ operator: "equals", value: "" });
    expect(changedTo("expression")).toMatchObject({ field: "expression", value: "" });
  });

  test("name any ICS property, and report where its name is", () => {
    const places: Place[] = [];
    const group = { ...newCondition("x"), rules: [line("1", { field: "property" })] };
    expect(toCondition(group, ["when"], places)).toEqual({ property: { name: "", contains: "a" } });
    expect(places).toContainEqual({ path: ["when", "property", "name"], target: "1:property" });

    const named = withLine(group, 0, { property: "X-SCRATCH", operator: "missing" });
    expect(toCondition(named)).toEqual({ property: { name: "X-SCRATCH", exists: false } });
    const several = fromCondition(
      { title: { equals: "a" }, property: { name: "X-A", equals: "b" } },
      "x",
    );
    places.length = 0;
    toCondition(several, [], places);
    expect(places).toContainEqual({ path: ["property", "name"], target: "x.1:property" });
  });

  test("tell typing from other changes", () => {
    const before: Group = { id: "x", combinator: "all", rules: [line("1"), line("2")] };
    expect(typedLine(before, withLine(before, 1, { value: "ab" }))).toBe("2");
    expect(typedLine(before, withLine(before, 1, { value: "ab", operator: "equals" }))).toBeNull();
    expect(typedLine(before, { ...before, combinator: "any" })).toBeNull();
    expect(typedLine(before, before)).toBeNull();
    expect(typedLine(before, withLine(before, 0, { property: "X" }))).toBe("1:property");
  });
});
