import {
  type Comparison,
  type Condition,
  conditionFields,
  type PropertyComparison,
} from "@calmeleon/core/rules";

// React Query Builder works on a tree of groups, the rule document on `Condition`. This module
// converts between the two without loss: saving an unchanged condition gives the same document.

/**
 * What a condition can look at. `property` is any ICS property, whose name somebody types.
 * `expression` is no field, but stands in the same list.
 */
export const subjects = [...conditionFields, "property", "expression"] as const;
export type Subject = (typeof subjects)[number];

/** `missing` is `exists: false` in the document. */
export const operators = [
  "contains",
  "containsWord",
  "equals",
  "matches",
  "exists",
  "missing",
] as const;
export type Operator = (typeof operators)[number];

/** `none` is `not: { any: [...] }` in the document. */
export const combinators = ["all", "any", "none"] as const;
export type Combinator = (typeof combinators)[number];

/** One line in the editor. Every line and group needs an `id`, or text fields lose the focus. */
export interface Line {
  id: string;
  field: Subject;
  /** Name of the ICS property, if `field` is `property`. */
  property?: string;
  operator: Operator;
  value: string;
}

export interface Group {
  id: string;
  combinator: Combinator;
  rules: (Group | Line)[];
  /**
   * How the document writes the group, if not as a list: `single` is a condition without the
   * list around it, `fields` several fields in one object. Ignored if that does not fit any more.
   */
  shape?: "single" | "fields";
}

export const isGroup = (node: Group | Line): node is Group => "rules" in node;

/** A place in the document and the part of the editor that shows it. */
export interface Place {
  path: (string | number)[];
  target: string;
}

export const newLine = (id: string, field: Subject = "title"): Line => ({
  id,
  field,
  operator: field === "source" ? "equals" : "contains",
  value: "",
});

type Field = Exclude<Subject, "expression">;

function toLine(id: string, field: Field, entry: Comparison | PropertyComparison): Line {
  if ("name" in entry) {
    const { name, ...comparison } = entry;
    return { ...toLine(id, field, comparison), property: name };
  }
  const [[operator, value] = ["contains", ""]] = Object.entries(entry);
  if (operator === "exists")
    return { id, field, operator: value ? "exists" : "missing", value: "" };
  return { id, field, operator: operator as Operator, value: String(value) };
}

function toNode(condition: Condition, id: string): Group | Line {
  const { all, any, not, expression, ...fields } = condition;
  const children = (conditions: Condition[]) =>
    conditions.map((child, index) => toNode(child, `${id}.${index}`));
  if (all) return { id, combinator: "all", rules: children(all) };
  if (any) return { id, combinator: "any", rules: children(any) };
  if (not?.any) return { id, combinator: "none", rules: children(not.any) };
  if (not) return { id, combinator: "none", shape: "single", rules: children([not]) };
  if (expression !== undefined) {
    return { ...newLine(id), field: "expression", value: expression };
  }
  const lines = (Object.entries(fields) as [Field, Comparison | PropertyComparison][]).map(
    ([field, comparison], index) => toLine(`${id}.${index}`, field, comparison),
  );
  const [line] = lines;
  return line && lines.length === 1
    ? { ...line, id }
    : { id, combinator: "all", shape: "fields", rules: lines };
}

/** The condition for the editor. All IDs start with `id`. */
export function fromCondition(condition: Condition, id: string): Group {
  const node = toNode(condition, id);
  return isGroup(node) ? node : singleLine(id, { ...node, id: `${id}.0` });
}

const singleLine = (id: string, line: Line): Group => ({
  id,
  combinator: "all",
  shape: "single",
  rules: [line],
});

/** What a new rule starts with. */
export const newCondition = (id: string, field?: Subject): Group =>
  singleLine(id, newLine(`${id}.0`, field));

function toComparison({ field, property = "", operator, value }: Line) {
  const comparison: Comparison =
    operator === "exists" || operator === "missing"
      ? { exists: operator === "exists" }
      : { [operator]: value };
  return field === "property" ? { name: property, ...comparison } : comparison;
}

/** What the text field for the name of a property is called in `Place`. */
export const propertyTarget = (id: string) => `${id}:property`;

/**
 * The condition for the document, which may still be faulty, for example with an empty text.
 * Adds to `places` where each line and group ended up below `path`.
 */
export function toCondition(
  node: Group | Line,
  path: Place["path"] = [],
  places: Place[] = [],
): Condition {
  places.push({ path, target: node.id });
  if (!isGroup(node)) {
    addPropertyPlace(node, path, places);
    return node.field === "expression"
      ? { expression: node.value }
      : { [node.field]: toComparison(node) };
  }

  const { combinator, rules, shape } = node;
  const children = (...below: string[]) =>
    rules.map((child, index) => toCondition(child, [...path, ...below, index], places));
  const only = shape === "single" && rules.length === 1 ? rules[0] : undefined;
  if (combinator === "any") return { any: children("any") };
  if (combinator === "none") {
    return only
      ? { not: toCondition(only, [...path, "not"], places) }
      : { not: { any: children("not", "any") } };
  }
  if (only) return toCondition(only, path, places);
  if (shape === "fields" && areDifferentFields(rules)) {
    for (const line of rules) {
      places.push({ path: [...path, line.field], target: line.id });
      addPropertyPlace(line, path, places);
    }
    return Object.fromEntries(rules.map((line) => [line.field, toComparison(line)]));
  }
  return { all: children("all") };
}

function addPropertyPlace({ id, field }: Line, path: Place["path"], places: Place[]) {
  if (field !== "property") return;
  places.push({ path: [...path, "property", "name"], target: propertyTarget(id) });
}

function areDifferentFields(nodes: (Group | Line)[]): nodes is (Line & { field: Field })[] {
  const fields = nodes.map((node) => (isGroup(node) ? "expression" : node.field));
  return (
    fields.length > 0 && !fields.includes("expression") && new Set(fields).size === fields.length
  );
}

const linesOf = (node: Group | Line): Line[] =>
  isGroup(node) ? node.rules.flatMap(linesOf) : [node];

const mapLines = (group: Group, change: (line: Line) => Line): Group => ({
  ...group,
  rules: group.rules.map((node) => (isGroup(node) ? mapLines(node, change) : change(node))),
});

const kindOf = (field: Subject) => (field === "source" || field === "expression" ? field : "text");

/**
 * Empties the lines whose field changed to one of another kind: a text to look for is neither a
 * source nor an expression. Between two text fields, the operator and the text stay.
 */
export function resetChangedLines(before: Group, after: Group): Group {
  const fields = new Map(linesOf(before).map(({ id, field }) => [id, field]));
  return mapLines(after, (line) => {
    const previous = fields.get(line.id);
    const isSameKind = previous === undefined || kindOf(previous) === kindOf(line.field);
    return isSameKind ? line : newLine(line.id, line.field);
  });
}

/** The text in which somebody typed, as the ID of its line or `propertyTarget`, if that is all. */
export function typedLine(before: Group, after: Group): string | null {
  const withoutTexts = (group: Group) =>
    JSON.stringify(mapLines(group, (line) => ({ ...line, value: "", property: "" })));
  if (withoutTexts(before) !== withoutTexts(after)) return null;
  const textsOf = (group: Group) =>
    linesOf(group).flatMap(({ id, value, property = "" }) => [
      [id, value] as const,
      [propertyTarget(id), property] as const,
    ]);
  const texts = new Map(textsOf(before));
  const changed = textsOf(after).filter(([target, text]) => texts.get(target) !== text);
  return changed.length === 1 ? changed[0]![0] : null;
}
