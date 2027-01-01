import {
  DEFAULT_TIME_ZONE,
  type EventFilter,
  type FilterKey,
  filterValueSchema,
  MAX_FILTER_VALUES,
  unitPaths,
  type UnitNode,
} from "@calmeleon/core";
import type { OccurrencePosition } from "@calmeleon/db";
import { z } from "zod";

import { InvalidQueryError, type ParameterProblem } from "../server/errors.ts";

// The parameters with which visitors choose events: in the API, in ICS links and on the website.

/** A parameter that can be repeated: `unit=a&unit=b`. */
const repeated = (description: string) =>
  z
    .preprocess(
      (value) => (typeof value === "string" ? [value] : value),
      z.array(filterValueSchema).min(1).max(MAX_FILTER_VALUES),
    )
    .optional()
    .meta({ description });

/** The filter fields that are open to everybody. Sources are left to published calendars. */
export const filterParameters = {
  unit: repeated("Path of a unit such as `example-org/music`, including everything below it"),
  category: repeated("Category, in any case"),
  place: repeated("`id` of a place, including everything inside of it"),
  location: repeated("Text in the place, its address or what the source calls it, in any case"),
  q: repeated("Text in title or description, in any case"),
  "-unit": repeated("Leaves out a unit and everything below it"),
  "-category": repeated("Leaves out a category"),
  "-place": repeated("Leaves out a place and everything inside of it"),
  "-location": repeated("Leaves out events with this text in the place"),
  "-q": repeated("Leaves out events with this text in title or description"),
} satisfies Partial<Record<FilterKey, z.ZodType>>;

export const filterParameterNames = Object.keys(
  filterParameters,
) as (keyof typeof filterParameters)[];

export const filterQuerySchema = z.strictObject(filterParameters);
export type FilterQuery = z.infer<typeof filterQuerySchema>;

/** A day, which begins in the time zone of the website, or a moment. */
const pointInTime = (description: string) =>
  z
    .union([z.iso.date(), z.iso.datetime({ offset: true })])
    // PostgreSQL does not know all years that ISO 8601 allows.
    .refine((text) => /^(19|2\d)/.test(text))
    .transform((text) =>
      text.includes("T")
        ? new Date(text)
        : new Date(
            Temporal.PlainDate.from(text).toZonedDateTime(DEFAULT_TIME_ZONE).epochMilliseconds,
          ),
    )
    .optional()
    .meta({ description });

export const MAX_LIMIT = 200;

export const eventQuerySchema = z.strictObject({
  from: pointInTime(
    "Leaves out dates that have ended by then. A day such as `2027-01-31`, which begins at midnight in the time zone Europe/Berlin, or a moment such as `2027-01-31T18:00:00Z`",
  ),
  to: pointInTime("Leaves out dates that start then or later. In the same form as `from`"),
  calendar: z
    .string()
    .min(1)
    .max(200)
    .optional()
    .meta({ description: "`slug` of a published calendar, whose filter then applies as well" }),
  ...filterParameters,
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_LIMIT)
    .default(50)
    .meta({ description: "Largest number of entries in the answer" }),
  cursor: z.string().max(200).optional().meta({
    description: "`nextCursor` of the previous answer; all other parameters stay as they were",
  }),
});
export type EventQuery = z.infer<typeof eventQuerySchema>;

/** The parameters of an address in the form that the schemas check. */
export function readParameters(parameters: URLSearchParams): Record<string, string | string[]> {
  return Object.fromEntries(
    [...new Set(parameters.keys())].map((name) => {
      const values = parameters.getAll(name);
      return [name, values.length === 1 ? values[0]! : values];
    }),
  );
}

/** What is wrong with the parameters, by parameter. */
export function toProblems({ issues }: Pick<z.core.$ZodError, "issues">): ParameterProblem[] {
  const problems = new Map<string, ParameterProblem>();
  for (const issue of issues) {
    if (issue.code === "unrecognized_keys") {
      for (const parameter of issue.keys) {
        problems.set(parameter, { parameter, code: "unknown-parameter" });
      }
    } else {
      const parameter = String(issue.path[0]);
      problems.set(parameter, { parameter, code: "invalid-value" });
    }
  }
  return [...problems.values()];
}

/** @throws InvalidQueryError */
export function parseFilterQuery(parameters: URLSearchParams): FilterQuery {
  const { data, error } = filterQuerySchema.safeParse(readParameters(parameters));
  if (error) throw new InvalidQueryError(toProblems(error));
  return data;
}

/**
 * Replaces the paths of units by their IDs.
 *
 * @throws InvalidQueryError if a unit or a place does not exist. An empty calendar would hide the mistake.
 */
export function toEventFilter(
  query: FilterQuery,
  units: Iterable<UnitNode>,
  places: readonly { id: string }[],
): EventFilter {
  const unitIds = unitPaths(units);
  const placeIds = new Map(places.map(({ id }) => [id, id]));
  const problems: ParameterProblem[] = [];
  const filter: EventFilter = {};
  for (const name of filterParameterNames) {
    const values = query[name];
    if (!values) continue;
    const ids = /unit$/.test(name) ? unitIds : /place$/.test(name) ? placeIds : null;
    if (!ids) {
      filter[name] = values;
      continue;
    }
    const found = values.flatMap((path) => ids.get(path) ?? []);
    if (found.length < values.length) problems.push({ parameter: name, code: "unknown-value" });
    filter[name] = found;
  }
  if (problems.length > 0) throw new InvalidQueryError(problems);
  return filter;
}

/** The filter as the query of an address, in a fixed order; empty without a filter. */
export function formatFilterQuery(query: FilterQuery): string {
  return new URLSearchParams(
    filterParameterNames.flatMap((name) => (query[name] ?? []).map((value) => [name, value])),
  ).toString();
}

const positionSchema = z.tuple([z.iso.datetime(), z.uuid()]);

export const encodeCursor = ({ startsAt, eventId }: OccurrencePosition): string =>
  Buffer.from(JSON.stringify([startsAt, eventId])).toString("base64url");

/** @throws InvalidQueryError if it is not a value that `encodeCursor` has made */
export function decodeCursor(cursor: string): OccurrencePosition {
  try {
    const text = Buffer.from(cursor, "base64url").toString();
    const [startsAt, eventId] = positionSchema.parse(JSON.parse(text));
    return { startsAt, eventId };
  } catch {
    throw new InvalidQueryError([{ parameter: "cursor", code: "invalid-value" }]);
  }
}
