import {
  Environment,
  EvaluationError,
  ParseError,
  TypeError as CelTypeError,
  type ASTNode,
} from "@marcbachmann/cel-js";

import {
  type ExpressionVariables,
  isPropertyName,
  listFields,
  textFields,
} from "./event-fields.ts";
import { compilePattern, type Pattern } from "./pattern.ts";
import type { ExpressionProblemCode, TextRange } from "./problems.ts";

// The library limits the size of an expression but not its running time. These limits do that:
// an expression repeats only over the lists of the event, never inside another repetition, and never
// builds longer texts out of itself.
const MAX_ELEMENTS = 200;
const MAX_DEPTH = 10;
/** Entries in each list of an event. */
const MAX_ENTRIES = 100;
const MAX_TEXT = 100_000;
/** Characters that all calls of `matchesPattern` in one run may read together. */
const MAX_PATTERN_TEXT = 500_000;

/** Characters that all calls of `property` in one run may return together. */
const MAX_PROPERTY_TEXT = 100_000;

const PATTERN_FUNCTION = "matchesPattern";
const PROPERTY_FUNCTION = "property";
const repetitions = new Set(["all", "exists", "exists_one", "filter"]);
const methods = new Set([
  ...repetitions,
  PATTERN_FUNCTION,
  "contains",
  "endsWith",
  "indexOf",
  "lastIndexOf",
  "lowerAscii",
  "size",
  "split",
  "startsWith",
  "substring",
  "trim",
  "upperAscii",
]);
const functions = new Set(["size", PROPERTY_FUNCTION]);
const lists: ReadonlySet<unknown> = new Set(listFields);

export interface ExpressionResults {
  bool: boolean;
  string: string;
}

export interface Expression<T> {
  /** Throws `ExpressionFailure` if there is no result for this event. */
  evaluate(variables: ExpressionVariables): T;
}

/** The expression cannot be used at all. */
export class ExpressionError extends Error {
  override readonly name = "ExpressionError";
  readonly code: ExpressionProblemCode;
  readonly range: TextRange | undefined;

  constructor(code: ExpressionProblemCode, message: string, range?: TextRange) {
    super(message);
    this.code = code;
    this.range = range && { start: range.start, end: range.end };
  }
}

/** The expression is valid, but failed on one event. */
export class ExpressionFailure extends Error {
  override readonly name = "ExpressionFailure";
}

const isNode = (value: unknown): value is ASTNode =>
  typeof value === "object" && value !== null && "op" in value && "args" in value;

function childNodes(value: unknown): ASTNode[] {
  if (isNode(value)) return [value];
  return Array.isArray(value) ? value.flatMap(childNodes) : [];
}

function checkAllowed(node: ASTNode, insideRepetition = false): void {
  const refuse = (message: string) => {
    throw new ExpressionError("expression-not-allowed", message, node.range);
  };
  let repeats = false;
  if (node.op === "call" && !functions.has(node.args[0])) {
    refuse(`The function "${node.args[0]}" is not available`);
  }
  if (node.op === "call" && node.args[0] === PROPERTY_FUNCTION) checkProperty(node.args[1][0]);
  if (node.op === "rcall") {
    const [name, receiver, parameters] = node.args;
    if (name === "matches") refuse(`Use "${PATTERN_FUNCTION}" instead of "matches"`);
    if (!methods.has(name)) refuse(`The function "${name}" is not available`);
    if (name === PATTERN_FUNCTION) checkPattern(parameters[0]);
    if (repetitions.has(name)) {
      repeats = true;
      if (insideRepetition) refuse(`"${name}" cannot be used inside another repetition`);
      if (receiver.op !== "id" || !lists.has(receiver.args)) {
        refuse(`"${name}" can only be used directly on a list of the event`);
      }
    }
  }
  for (const child of childNodes(node.args)) checkAllowed(child, insideRepetition || repeats);
}

/** Patterns must be fixed, so that they can be checked now and never come from an event. */
function checkPattern(node: ASTNode | undefined): void {
  if (!node) return; // Reported by the type check.
  if (node.op !== "value" || typeof node.args !== "string") {
    throw new ExpressionError(
      "expression-not-allowed",
      `"${PATTERN_FUNCTION}" needs a pattern in quotes`,
      node.range,
    );
  }
  try {
    compilePattern(node.args, { ignoreCase: false });
  } catch (error) {
    throw new ExpressionError("expression-syntax", (error as Error).message, node.range);
  }
}

/** Names must be fixed as well, so that a typing error shows when the rule is saved. */
function checkProperty(node: ASTNode | undefined): void {
  if (!node) return; // Reported by the type check.
  if (node.op === "value" && typeof node.args === "string" && isPropertyName(node.args)) return;
  throw new ExpressionError(
    "expression-not-allowed",
    `"${PROPERTY_FUNCTION}" needs the name of an available property in quotes`,
    node.range,
  );
}

/** Translates the library's error. Its `message` holds a drawing of the source; we want one line. */
function toExpressionError(error: unknown): ExpressionError {
  if (error instanceof ParseError) {
    const tooLarge = error.code === "limit_exceeded";
    return new ExpressionError(
      tooLarge ? "expression-too-large" : "expression-syntax",
      error.summary,
      error.range,
    );
  }
  if (error instanceof CelTypeError) {
    const unknownField = error.code === "unknown_variable";
    return new ExpressionError(
      unknownField ? "expression-unknown-field" : "expression-type",
      error.summary,
      error.range,
    );
  }
  throw error;
}

function createCompiler() {
  const patterns = new Map<string, Pattern>();
  // Evaluation is synchronous, so these are enough. They are set before every run.
  let patternText = 0;
  let propertyText = 0;
  let propertyOf: ExpressionVariables["property"] = () => "";

  const environment = new Environment({
    limits: { maxAstNodes: MAX_ELEMENTS, maxDepth: MAX_DEPTH },
  });
  for (const field of textFields) environment.registerVariable(field, "string");
  for (const field of listFields) environment.registerVariable(field, "list<string>");
  environment
    .registerFunction(`${PROPERTY_FUNCTION}(string): string`, (name: string) => {
      const text = propertyOf(name);
      propertyText += text.length;
      if (propertyText > MAX_PROPERTY_TEXT) {
        throw new ExpressionFailure(`"${PROPERTY_FUNCTION}" had to read too much text`);
      }
      return text;
    })
    .registerFunction(
      `string.${PATTERN_FUNCTION}(string): bool`,
      (text: string, source: string) => {
        patternText += text.length;
        if (patternText > MAX_PATTERN_TEXT) {
          throw new ExpressionFailure(`"${PATTERN_FUNCTION}" had to read too much text`);
        }
        let pattern = patterns.get(source);
        if (!pattern) {
          pattern = compilePattern(source, { ignoreCase: false });
          patterns.set(source, pattern);
        }
        return pattern.test(text);
      },
    );

  return function compile(source: string, type: keyof ExpressionResults): Expression<unknown> {
    let parsed;
    try {
      parsed = environment.parse(source);
    } catch (error) {
      throw toExpressionError(error);
    }
    checkAllowed(parsed.ast);
    const checked = parsed.check();
    if (!checked.valid) throw toExpressionError(checked.error);
    if (checked.type !== type) {
      const wanted = type === "bool" ? "true or false" : "a text";
      throw new ExpressionError(
        "expression-result",
        `The expression must give ${wanted}, not ${checked.type}`,
        { start: 0, end: source.length },
      );
    }

    return {
      evaluate(variables) {
        const { texts, lists, property } = variables;
        const entries = Object.values(lists);
        const length = [...entries.flat(), ...Object.values(texts)].join("").length;
        if (entries.some((list) => list.length > MAX_ENTRIES) || length > MAX_TEXT) {
          throw new ExpressionFailure("The event is too large for expressions");
        }
        patternText = 0;
        propertyText = 0;
        propertyOf = property;
        try {
          return parsed({ ...texts, ...lists }) as unknown;
        } catch (error) {
          throw new ExpressionFailure(
            error instanceof EvaluationError ? error.summary : (error as Error).message,
          );
        }
      },
    };
  };
}

/**
 * Checks a CEL expression and prepares it for many events.
 * Throws `ExpressionError` if it is not valid, not allowed or does not give the wanted type.
 */
export function compileExpression<T extends keyof ExpressionResults>(
  source: string,
  type: T,
): Expression<ExpressionResults[T]> {
  // A compiler per expression keeps its pattern cache as long as the expression lives.
  return createCompiler()(source, type) as Expression<ExpressionResults[T]>;
}
