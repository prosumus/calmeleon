import {
  type Condition,
  type DuplicateRule,
  parseRuleSet,
  type RuleSet,
  type RuleSetProblem,
  type TransformField,
  transformFields,
} from "@calmeleon/core/rules";

import { fromCondition, type Group, newCondition, type Place, toCondition } from "./conditions.ts";

/** The sections of a rule set in the order in which they apply. */
export const sections = ["filter", "transform", "organiser", "duplicates"] as const;
export type Section = (typeof sections)[number];

/** One replacement of a `transform` rule. */
export interface Change {
  id: string;
  field: TransformField;
  replace: string;
  with: string;
}

/** The unit that an `organiser` rule assigns. An empty path means that none is chosen yet. */
export type UnitChoice =
  { kind: "fixed"; path: string } | { kind: "expression"; expression: string };

interface Named {
  /** Only for the editor; the document has no IDs. */
  id: string;
  name: string;
}
export type EditorRule = Named &
  (
    | { section: "filter"; when: Group }
    | { section: "transform"; when: Group; changes: Change[] }
    | { section: "organiser"; when: Group; unit: UnitChoice }
    | ({ section: "duplicates" } & Pick<DuplicateRule, "require" | "verdict">)
  );
export type RuleOf<S extends Section> = Extract<EditorRule, { section: S }>;

/** A rule set as the editor holds it. */
export interface EditorRules {
  rules: Record<Section, EditorRule[]>;
  /** Sections that the document has even if they are empty. */
  present: readonly Section[];
}

/** Prepares a rule set for the editor. All IDs start with `prefix` and are the same every time. */
export function fromRuleSet(ruleSet: RuleSet, prefix: string): EditorRules {
  const id = (section: Section, index: number) => `${prefix}-${section}-${index}`;
  const when = (condition: Condition, ruleId: string) => fromCondition(condition, `${ruleId}.when`);
  return {
    present: sections.filter((section) => ruleSet[section] !== undefined),
    rules: {
      filter: (ruleSet.filter ?? []).map((rule, index) => ({
        section: "filter",
        id: id("filter", index),
        name: rule.name,
        when: when(rule.when, id("filter", index)),
      })),
      transform: (ruleSet.transform ?? []).map((rule, index) => ({
        section: "transform",
        id: id("transform", index),
        name: rule.name,
        when: when(rule.when, id("transform", index)),
        changes: Object.entries(rule.set).map(([field, change], position) => ({
          id: `${id("transform", index)}.set.${position}`,
          field: field as TransformField,
          ...change,
        })),
      })),
      organiser: (ruleSet.organiser ?? []).map((rule, index) => ({
        section: "organiser",
        id: id("organiser", index),
        name: rule.name,
        when: when(rule.when, id("organiser", index)),
        unit:
          typeof rule.unit === "string"
            ? { kind: "fixed", path: rule.unit }
            : { kind: "expression", expression: rule.unit.expression },
      })),
      duplicates: (ruleSet.duplicates ?? []).map(({ name, require, verdict }, index) => ({
        section: "duplicates",
        id: id("duplicates", index),
        name,
        require,
        verdict,
      })),
    },
  };
}

/** What a part of a rule is called in `Place`. */
export const targetOf = (rule: EditorRule, part: string) => `${rule.id}:${part}`;

function toRule(rule: EditorRule, path: Place["path"], places: Place[]): object {
  const { name } = rule;
  places.push(
    { path, target: rule.id },
    { path: [...path, "name"], target: targetOf(rule, "name") },
  );
  if (rule.section === "duplicates") {
    for (const part of ["require", "verdict"]) {
      places.push({ path: [...path, part], target: targetOf(rule, part) });
    }
    return { name, require: rule.require, verdict: rule.verdict };
  }

  const when = toCondition(rule.when, [...path, "when"], places);
  switch (rule.section) {
    case "filter":
      return { name, when, action: "drop" };
    case "transform":
      places.push({ path: [...path, "set"], target: targetOf(rule, "set") });
      for (const { id, field } of rule.changes) {
        places.push({ path: [...path, "set", field], target: id });
      }
      return {
        name,
        when,
        set: Object.fromEntries(
          rule.changes.map((change) => [
            change.field,
            { replace: change.replace, with: change.with },
          ]),
        ),
      };
    case "organiser":
      places.push({ path: [...path, "unit"], target: targetOf(rule, "unit") });
      if (rule.unit.kind === "expression") {
        return { name, when, unit: { expression: rule.unit.expression } };
      }
      return { name, when, ...(rule.unit.path !== "" && { unit: rule.unit.path }) };
  }
}

/** The document for these rules, which may still be faulty, and where each part ended up in it. */
export function toDocument({ rules, present }: EditorRules): { document: object; places: Place[] } {
  const places: Place[] = [];
  const document = Object.fromEntries(
    sections
      .filter((section) => rules[section].length > 0 || present.includes(section))
      .map((section) => [
        section,
        rules[section].map((rule, index) => toRule(rule, [section, index], places)),
      ]),
  );
  return { document: { version: 1, ...document }, places };
}

/** A problem together with the faulty part of an expression. */
export interface ShownProblem extends RuleSetProblem {
  part?: string;
}

export interface Problems {
  all: ShownProblem[];
  /** By the part of the editor that shows them; see `Place`. */
  byTarget: ReadonlyMap<string, ShownProblem[]>;
  /** The IDs of all rules with a problem. */
  faultyRules: ReadonlySet<string>;
  /** Problems that belong to no rule, such as too many rules in a section. */
  general: ShownProblem[];
}

const startsWith = (path: Place["path"], start: Place["path"]) =>
  start.every((key, index) => path[index] === key);

const valueAt = (document: unknown, path: Place["path"]) =>
  path.reduce<unknown>(
    (value, key) => (value as Record<string | number, unknown> | undefined)?.[key],
    document,
  );

/** Finds the part of the editor that each problem belongs to: the closest one around it. */
export function locateProblems(rules: EditorRules, problems: readonly RuleSetProblem[]): Problems {
  const byTarget = new Map<string, ShownProblem[]>();
  const faultyRules = new Set<string>();
  const general: ShownProblem[] = [];
  const { document, places } =
    problems.length > 0 ? toDocument(rules) : { document: {}, places: [] };
  const all = problems.map((problem): ShownProblem => {
    const text = problem.range && valueAt(document, problem.path);
    const part = typeof text === "string" && text.slice(problem.range?.start, problem.range?.end);
    return part ? { ...problem, part } : problem;
  });
  for (const problem of all) {
    let closest: Place | undefined;
    for (const place of places) {
      // Of two at the same place, the later one is further inside.
      if (
        startsWith(problem.path, place.path) &&
        place.path.length >= (closest?.path.length ?? 0)
      ) {
        closest = place;
      }
    }
    if (!closest) {
      general.push(problem);
      continue;
    }
    byTarget.set(closest.target, [...(byTarget.get(closest.target) ?? []), problem]);
    const [section, index] = problem.path;
    const rule = rules.rules[section as Section][index as number];
    if (rule) faultyRules.add(rule.id);
  }
  return { all, byTarget, faultyRules, general };
}

/** Checks the rules exactly as the server does before it saves them. */
export function checkRules(rules: EditorRules, units: Iterable<string>): Problems {
  const result = parseRuleSet(toDocument(rules).document, { units });
  return locateProblems(rules, result.ok ? [] : result.problems);
}

/** A new rule of the section, which still has to be filled in. */
export function newRule(section: Section, id: string, name: string): EditorRule {
  const named = { id, name };
  switch (section) {
    case "filter":
      return { ...named, section, when: newCondition(`${id}.when`) };
    case "transform":
      return {
        ...named,
        section,
        when: newCondition(`${id}.when`, "source"),
        changes: [newChange(`${id}.set.0`, [])!],
      };
    case "organiser":
      return {
        ...named,
        section,
        when: newCondition(`${id}.when`, "organizer"),
        unit: { kind: "fixed", path: "" },
      };
    case "duplicates":
      return {
        ...named,
        section,
        require: { start: "equal", title: { similarity: 0.9, numbers: "equal" } },
        verdict: "review",
      };
  }
}

/** A replacement for the first field that has none yet, or `null` if all have one. */
export function newChange(id: string, existing: readonly Change[]): Change | null {
  const field = transformFields.find((name) => !existing.some((change) => change.field === name));
  return field ? { id, field, replace: "", with: "" } : null;
}
