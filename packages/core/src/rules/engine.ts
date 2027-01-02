import type { SourceEvent } from "../events/source-event.ts";
import {
  changeField,
  conditionFields,
  expressionVariables,
  type ExpressionVariables,
  fieldValues,
  propertyValues,
  type RuleInput,
  type TransformField,
} from "./event-fields.ts";
import { compileExpression, ExpressionFailure } from "./expression.ts";
import { compilePattern } from "./pattern.ts";
import type { Comparison, Condition, OrganiserRule, RuleSet, TransformRule } from "./rule-set.ts";

/** Names one rule of a rule set. */
export interface RuleRef {
  section: "filter" | "transform" | "organiser";
  /** Position in the section, counted from 0. */
  index: number;
  name: string;
}

/** A rule that could not be used for an event. The rule then does not apply. */
export interface RuleFailure {
  rule: RuleRef;
  code:
    | "expression-failed"
    /** The unit does not exist, or not any more. */
    | "unknown-unit"
    /** A replacement would have made a text too long, or the text already was. */
    | "text-too-long";
  /** In English, for the run log. Can contain text from the event. */
  message: string;
}

export interface RuleOutcome {
  /** The `filter` rule that removed the event. The other sections are then skipped. */
  droppedBy: RuleRef | null;
  /** The event after the `transform` rules. */
  event: SourceEvent;
  /** `transform` rules that changed something, in order. */
  transformedBy: RuleRef[];
  /** Path of the unit, or `null` if the event stays unassigned. */
  unit: string | null;
  /** The `organiser` rule that chose the unit, or `null` for a linked organiser or the source's default. */
  assignedBy: RuleRef | null;
  failures: RuleFailure[];
}

export interface RuleEngineOptions {
  /** Paths of all existing units. See `unitPaths`. */
  units: Iterable<string>;
  /** Path of the default unit per source `slug`. */
  defaultUnits: ReadonlyMap<string, string>;
  /** Path of the unit per UID of an organiser. Comes before the default unit. */
  linkedUnits?: ReadonlyMap<string, string>;
}

export interface RuleEngine {
  /** Runs the filter, transform and organiser rules. The given event is not changed. */
  apply(input: RuleInput): RuleOutcome;
}

type Fail = (code: RuleFailure["code"], message: string) => void;

/** `null` means that an expression failed, so that nobody knows. */
type Test = (input: RuleInput, fail: Fail) => boolean | null;

const fold = (text: string) => text.normalize("NFC").toLowerCase();

const WORD_CHARACTER = /[\p{L}\p{M}\p{N}_]/u;

/** Both texts folded. `\b` of RE2 is no help here: it takes umlauts for the end of a word. */
function containsWord(text: string, word: string): boolean {
  const isWordCharacter = (character: string | undefined) =>
    character !== undefined && WORD_CHARACTER.test(character);
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1)) {
    const before = Array.from(text.slice(Math.max(0, at - 2), at)).at(-1);
    const end = at + word.length;
    const after = Array.from(text.slice(end, end + 2))[0];
    if (!isWordCharacter(before) && !isWordCharacter(after)) return true;
  }
  return false;
}

function compileComparison(comparison: Comparison): (values: string[]) => boolean {
  const { equals, contains, containsWord: word, matches, exists } = comparison;
  const some = (test: (text: string) => boolean) => (values: string[]) => values.some(test);
  if (equals !== undefined) {
    const wanted = fold(equals);
    return some((text) => fold(text) === wanted);
  }
  if (contains !== undefined) {
    const wanted = fold(contains);
    return some((text) => fold(text).includes(wanted));
  }
  if (word !== undefined) {
    const wanted = fold(word);
    return some((text) => containsWord(fold(text), wanted));
  }
  if (matches !== undefined) {
    const pattern = compilePattern(matches, { ignoreCase: true });
    return some((text) => pattern.test(text));
  }
  return (values) => values.length > 0 === exists;
}

/** True if every test is true, false if one is false, otherwise unknown. */
const every =
  (tests: Test[]): Test =>
  (input, fail) => {
    let result: boolean | null = true;
    for (const test of tests) {
      const current = test(input, fail);
      if (current === false) return false;
      if (current === null) result = null;
    }
    return result;
  };

/** A failed test stays failed, so that a mistake in an expression never makes a rule apply. */
const not =
  (test: Test): Test =>
  (input, fail) => {
    const result = test(input, fail);
    return result === null ? null : !result;
  };

function compileCondition(condition: Condition): Test {
  const { all, any, not: inverted, expression, property } = condition;
  if (all) return every(all.map(compileCondition));
  // "One applies" is the same as "not all of them do not apply".
  if (any) return not(every(any.map((entry) => not(compileCondition(entry)))));
  if (inverted) return not(compileCondition(inverted));
  if (expression !== undefined) return orFailure(compileExpression(expression, "bool"));
  const ofFields = conditionFields.flatMap((field): Test[] => {
    const comparison = condition[field];
    if (!comparison) return [];
    const test = compileComparison(comparison);
    return [(input) => test(fieldValues(input, field))];
  });
  if (property) {
    const { name, ...comparison } = property;
    const test = compileComparison(comparison);
    ofFields.push((input) => test(propertyValues(input, name)));
  }
  return every(ofFields);
}

/** Runs an expression; a failure is reported and gives `null`. */
function orFailure<T>(expression: { evaluate(variables: ExpressionVariables): T }) {
  return (input: RuleInput, fail: Fail): T | null => {
    try {
      return expression.evaluate(expressionVariables(input));
    } catch (error) {
      if (!(error instanceof ExpressionFailure)) throw error;
      fail("expression-failed", error.message);
      return null;
    }
  };
}

function compileChanges(set: TransformRule["set"]) {
  const changes = Object.entries(set).flatMap(([field, replacement]) => {
    if (!replacement) return [];
    const pattern = compilePattern(replacement.replace, { ignoreCase: true });
    return [{ field: field as TransformField, pattern, replacement: replacement.with }];
  });
  return (event: SourceEvent, fail: Fail) =>
    changes.reduce(
      (current, { field, pattern, replacement }) =>
        changeField(current, field, (text) => {
          const replaced = pattern.replace(text, replacement);
          if (replaced === null) fail("text-too-long", `The text in "${field}" is too long`);
          return replaced ?? text;
        }),
      event,
    );
}

function compileUnit(unit: OrganiserRule["unit"]) {
  return typeof unit === "string"
    ? () => unit
    : orFailure(compileExpression(unit.expression, "string"));
}

/**
 * Prepares a checked rule set for many events. Expects what `parseRuleSet` accepted; units may
 * have disappeared since.
 */
export function createRuleEngine(ruleSet: RuleSet, options: RuleEngineOptions): RuleEngine {
  const units = new Set(options.units);

  const prepare = <R extends { name: string; when: Condition }, A>(
    section: RuleRef["section"],
    rules: R[] | undefined,
    action: (rule: R) => A,
  ) =>
    (rules ?? []).map((rule, index) => ({
      ref: { section, index, name: rule.name } satisfies RuleRef,
      test: compileCondition(rule.when),
      action: action(rule),
    }));

  const filters = prepare("filter", ruleSet.filter, () => null);
  const transforms = prepare("transform", ruleSet.transform, ({ set }) => compileChanges(set));
  const organisers = prepare("organiser", ruleSet.organiser, ({ unit }) => compileUnit(unit));

  return {
    apply({ event: original, source }) {
      const failures: RuleFailure[] = [];
      const failIn =
        (rule: RuleRef): Fail =>
        (code, message) =>
          void failures.push({ rule, code, message });

      let event = original;
      const transformedBy: RuleRef[] = [];
      const outcome = (result: Pick<RuleOutcome, "droppedBy" | "unit" | "assignedBy">) => ({
        ...result,
        event,
        transformedBy,
        failures,
      });

      for (const { ref, test } of filters) {
        if (test({ event, source }, failIn(ref))) {
          return outcome({ droppedBy: ref, unit: null, assignedBy: null });
        }
      }

      for (const { ref, test, action } of transforms) {
        if (!test({ event, source }, failIn(ref))) continue;
        const changed = action(event, failIn(ref));
        if (JSON.stringify(changed) === JSON.stringify(event)) continue;
        event = changed;
        transformedBy.push(ref);
      }

      for (const { ref, test, action } of organisers) {
        const fail = failIn(ref);
        if (!test({ event, source }, fail)) continue;
        const unit = action({ event, source }, fail);
        if (unit === null) continue;
        if (units.has(unit)) return outcome({ droppedBy: null, unit, assignedBy: ref });
        fail("unknown-unit", `There is no unit "${unit}"`);
      }

      const { uid } = event.organizerDetails;
      const linked = uid === null ? undefined : options.linkedUnits?.get(uid);
      const unit = linked ?? options.defaultUnits.get(source) ?? null;
      return outcome({ droppedBy: null, unit, assignedBy: null });
    },
  };
}
