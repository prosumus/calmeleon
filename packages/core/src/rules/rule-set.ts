import { z } from "zod";

import {
  conditionFields,
  isPropertyName,
  transformFields,
  type ConditionField,
} from "./event-fields.ts";
import { compileExpression, ExpressionError, type ExpressionResults } from "./expression.ts";
import { compilePattern } from "./pattern.ts";
import type { RuleSetProblem, RuleSetProblemCode, TextRange } from "./problems.ts";

const MAX_RULES = 500;
const MAX_TEXT = 1000;
const MAX_EXPRESSION = 5000;
/** Levels of lists and objects in a document. Far more than an editor shows. */
const MAX_LEVELS = 50;

/** Passed through Zod's own issues, which know no codes of ours. */
interface IssueDetails {
  code: RuleSetProblemCode;
  range?: TextRange;
}

const details = (code: RuleSetProblemCode, range?: TextRange): { params: IssueDetails } => ({
  params: { code, ...(range && { range }) },
});

const text = z.string().min(1).max(MAX_TEXT);

const pattern = text.superRefine((source, context) => {
  try {
    compilePattern(source, { ignoreCase: true });
  } catch (error) {
    context.addIssue({
      code: "custom",
      message: (error as Error).message,
      ...details("invalid-pattern"),
    });
  }
});

const expression = (type: keyof ExpressionResults) =>
  z
    .string()
    .min(1)
    .max(MAX_EXPRESSION)
    .superRefine((source, context) => {
      try {
        compileExpression(source, type);
      } catch (error) {
        if (!(error instanceof ExpressionError)) throw error;
        const { code, message, range } = error;
        context.addIssue({ code: "custom", message, ...details(code, range) });
      }
    });

const operators = {
  equals: text.optional(),
  contains: text.optional(),
  containsWord: text.optional(),
  matches: pattern.optional(),
  exists: z.boolean().optional(),
};
const oneOperator = {
  message: "A field needs exactly one operator",
  ...details("operator-count"),
};

const comparison = z
  .strictObject(operators)
  .refine((given) => Object.keys(given).length === 1, oneOperator);

const propertyComparison = z
  .strictObject({
    name: z.string().refine(isPropertyName, {
      message: "Not the name of an ICS property that rules can use",
      ...details("property-name"),
    }),
    ...operators,
  })
  .refine((given) => Object.keys(given).length === 2, oneOperator);

/** What is asked of one field. Exactly one operator is set. */
export type Comparison = z.infer<typeof comparison>;

/** What is asked of an ICS property that has no field of its own. */
export type PropertyComparison = z.infer<typeof propertyComparison>;

/**
 * When a rule applies. Either one of `all`, `any`, `not` and `expression`, or one or more
 * fields, which must all fit.
 */
export interface Condition extends Partial<Record<ConditionField, Comparison | undefined>> {
  all?: Condition[] | undefined;
  any?: Condition[] | undefined;
  not?: Condition | undefined;
  expression?: string | undefined;
  property?: PropertyComparison | undefined;
}

const standsAlone = ["all", "any", "not", "expression"];

const condition: z.ZodType<Condition> = z.lazy(() =>
  z
    .strictObject({
      all: z.array(condition).min(1).optional(),
      any: z.array(condition).min(1).optional(),
      not: condition.optional(),
      expression: expression("bool").optional(),
      property: propertyComparison.optional(),
      ...(Object.fromEntries(
        conditionFields.map((field) => [field, comparison.optional()]),
      ) as Record<ConditionField, z.ZodOptional<typeof comparison>>),
    })
    .refine(
      (value) => {
        const keys = Object.keys(value);
        return keys.length === 1 || (keys.length > 1 && !keys.some((k) => standsAlone.includes(k)));
      },
      {
        message: `A condition needs at least one entry, and ${standsAlone.join(", ")} stand alone`,
        ...details("condition-shape"),
      },
    ),
);

const unitPath = text.regex(
  /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/,
  "A unit is named by its path, such as example-org/music",
);

const replacement = z.strictObject({ replace: pattern, with: z.string().max(MAX_TEXT) });

const similarity = z.strictObject({
  similarity: z.number().gt(0).max(1),
  numbers: z.literal("equal").optional(),
});
const equal = z.literal("equal");

const named = { name: text };
const rules = <T extends z.ZodType>(rule: T) => z.array(rule).max(MAX_RULES).optional();

const ruleSet = z.strictObject({
  version: z.literal(1),
  filter: rules(z.strictObject({ ...named, when: condition, action: z.literal("drop") })),
  transform: rules(
    z.strictObject({
      ...named,
      when: condition,
      set: z
        .strictObject(
          Object.fromEntries(
            transformFields.map((field) => [field, replacement.optional()]),
          ) as Record<(typeof transformFields)[number], z.ZodOptional<typeof replacement>>,
        )
        .refine((fields) => Object.keys(fields).length > 0, {
          message: "At least one field must be set",
          ...details("empty"),
        }),
    }),
  ),
  organiser: rules(
    z.strictObject({
      ...named,
      when: condition,
      unit: z.union([unitPath, z.strictObject({ expression: expression("string") })]),
    }),
  ),
  duplicates: rules(
    z
      .strictObject({
        ...named,
        require: z
          .strictObject({
            uid: equal.optional(),
            start: equal.optional(),
            title: z.union([equal, similarity]).optional(),
            location: z.union([equal, similarity]).optional(),
            place: equal.optional(),
          })
          .refine((fields) => Object.keys(fields).length > 0, {
            message: "At least one field must be compared",
            ...details("empty"),
          }),
        verdict: z.enum(["merge", "review", "distinct"]),
      })
      .refine(
        ({ verdict, require: { title } }) =>
          verdict !== "merge" || typeof title !== "object" || title.numbers === "equal",
        {
          message: 'A rule that merges similar titles needs "numbers: equal"',
          path: ["require", "title"],
          ...details("numbers-required"),
        },
      ),
  ),
});

/** A rule set as docs/rules.md describes it. Obtain one from `parseRuleSet`. */
export type RuleSet = z.infer<typeof ruleSet>;
export type FilterRule = NonNullable<RuleSet["filter"]>[number];
export type TransformRule = NonNullable<RuleSet["transform"]>[number];
export type OrganiserRule = NonNullable<RuleSet["organiser"]>[number];
export type DuplicateRule = NonNullable<RuleSet["duplicates"]>[number];

export type RuleSetResult =
  { ok: true; ruleSet: RuleSet } | { ok: false; problems: RuleSetProblem[] };

export interface RuleSetContext {
  /** Paths of all existing units, such as `example-org/music`. See `unitPaths`. */
  units: Iterable<string>;
}

type Path = RuleSetProblem["path"];

/** Path of the first value that is nested too deeply. Does not recurse, so it cannot overflow. */
function findTooDeep(document: unknown): Path | null {
  const open: { value: unknown; path: Path }[] = [{ value: document, path: [] }];
  for (let entry = open.pop(); entry; entry = open.pop()) {
    const { value, path } = entry;
    if (typeof value !== "object" || value === null) continue;
    if (path.length >= MAX_LEVELS) return path;
    for (const [key, child] of Object.entries(value)) {
      open.push({ value: child, path: [...path, Array.isArray(value) ? Number(key) : key] });
    }
  }
  return null;
}

function valueAt(document: unknown, path: PropertyKey[]): unknown {
  return path.reduce<unknown>(
    (value, key) => (value as Record<PropertyKey, unknown> | null | undefined)?.[key],
    document,
  );
}

function toProblems(issue: z.core.$ZodIssue, document: unknown): RuleSetProblem[] {
  const path = issue.path as Path;
  const problem = (code: RuleSetProblemCode, message = issue.message): RuleSetProblem[] => [
    { code, path, message },
  ];
  switch (issue.code) {
    case "custom": {
      const { code, range } = issue.params as unknown as IssueDetails;
      return [{ code, path, message: issue.message, ...(range && { range }) }];
    }
    case "unrecognized_keys":
      return issue.keys.map((key) => ({
        code: "unknown-key",
        path: [...path, key],
        message: `Unknown key: "${key}"`,
      }));
    case "invalid_union": {
      // Of the alternatives, only those of the right type are worth explaining.
      const fitting = issue.errors.filter(
        (issues) => !issues.some((inner) => inner.path.length === 0),
      );
      if (fitting.length !== 1 || !fitting[0]) break;
      return fitting[0].flatMap((inner) =>
        toProblems({ ...inner, path: [...path, ...inner.path] }, document),
      );
    }
    case "too_small":
      return problem(issue.origin === "number" ? "invalid-value" : "empty");
    case "too_big":
      return problem(issue.origin === "number" ? "invalid-value" : "too-long");
    case "invalid_format":
      return problem("invalid-value");
  }
  const value = valueAt(document, path);
  if (value === undefined) return problem("missing", "Required value is missing");
  return problem(issue.code === "invalid_value" ? "invalid-value" : "wrong-type");
}

/** A misspelt key also makes its object look empty. Reporting that as well would only confuse. */
function followsFromUnknownKey(issue: z.core.$ZodIssue, all: z.core.$ZodIssue[]): boolean {
  const place = issue.path.join("/");
  return (
    issue.code === "custom" &&
    all.some((other) => other.code === "unrecognized_keys" && other.path.join("/") === place)
  );
}

/**
 * Checks a rule document, for example from the editor or the database. Reports all problems at
 * once, each with its place. The document is returned as it was given, without added defaults.
 */
export function parseRuleSet(document: unknown, context: RuleSetContext): RuleSetResult {
  const tooDeep = findTooDeep(document);
  if (tooDeep) {
    const message = `More than ${MAX_LEVELS} levels of nesting`;
    return { ok: false, problems: [{ code: "too-deep", path: tooDeep, message }] };
  }

  const result = ruleSet.safeParse(document);
  if (!result.success) {
    return {
      ok: false,
      problems: result.error.issues
        .filter((issue) => !followsFromUnknownKey(issue, result.error.issues))
        .flatMap((issue) => toProblems(issue, document)),
    };
  }

  const units = new Set(context.units);
  const problems = (result.data.organiser ?? []).flatMap(({ unit }, index): RuleSetProblem[] => {
    if (typeof unit !== "string" || units.has(unit)) return [];
    const path = ["organiser", index, "unit"];
    return [{ code: "unknown-unit", path, message: `There is no unit "${unit}"` }];
  });
  return problems.length > 0 ? { ok: false, problems } : { ok: true, ruleSet: result.data };
}
