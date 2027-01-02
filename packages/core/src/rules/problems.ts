/** Why a rule set is refused. */
export interface RuleSetProblem {
  code: RuleSetProblemCode;
  /** Place in the document, for example `["organiser", 2, "when", "title", "matches"]`. */
  path: (string | number)[];
  /** In English, for logs and the API. The UI translates by `code`. */
  message: string;
  /** Part of the expression that is wrong, as offsets into its text. Only for expressions. */
  range?: TextRange;
  /** Line and column in the YAML text, counted from 1. Only if the rule set came as YAML. */
  position?: { line: number; column: number };
}

export interface TextRange {
  start: number;
  end: number;
}

export type ExpressionProblemCode =
  | "expression-syntax"
  /** More than 200 elements or 10 levels of nesting. */
  | "expression-too-large"
  /** A field that does not exist. */
  | "expression-unknown-field"
  /** A function that does not exist or is not allowed, or a repetition over something else. */
  | "expression-not-allowed"
  /** A part has the wrong type, for example a text compared with a number. */
  | "expression-type"
  /** The expression is valid but gives something else than is needed here. */
  | "expression-result";

export type RuleSetProblemCode =
  | ExpressionProblemCode
  /** The text is not YAML, or uses aliases, which are refused. */
  | "yaml"
  | "missing"
  | "empty"
  | "too-long"
  | "too-deep"
  | "wrong-type"
  | "invalid-value"
  | "unknown-key"
  /** A condition needs at least one entry, and `all`, `any`, `not` and `expression` stand alone. */
  | "condition-shape"
  /** A field needs exactly one operator. */
  | "operator-count"
  | "invalid-pattern"
  /** Not the name of a property, or one that is never kept, such as `ATTENDEE`. */
  | "property-name"
  | "unknown-unit"
  /** A rule that merges similar titles must ask for equal numbers. */
  | "numbers-required";
