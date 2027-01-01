import { z } from "zod";

/** What events can be filtered by. Each field can also exclude, with a hyphen before its name. */
export const filterFields = ["unit", "category", "source", "place", "location", "q"] as const;
export type FilterField = (typeof filterFields)[number];
export type FilterKey = FilterField | `-${FilterField}`;

/** Every key of a filter, those that exclude after those that include. */
export const filterKeys: readonly FilterKey[] = [
  ...filterFields,
  ...filterFields.map((field) => `-${field}` as const),
];

/**
 * Selects published events. Several values of one field mean "or", different fields mean "and".
 * `unit`, `source` and `place` hold IDs, so that a filter survives a new name; a unit and a place
 * include everything below them. Without any field all events match.
 */
export type EventFilter = Partial<Record<FilterKey, string[]>>;

/** Keeps the query small, because anybody can send a filter. */
export const MAX_FILTER_VALUES = 50;
const MAX_VALUE_LENGTH = 200;

/** One value of a field. Never empty: an empty text would match everything. */
export const filterValueSchema = z.string().trim().min(1).max(MAX_VALUE_LENGTH);

const values = (schema: z.ZodType<string>) => z.array(schema).min(1).max(MAX_FILTER_VALUES);

const fieldSchemas: Record<FilterField, z.ZodType<string>> = {
  unit: z.uuid(),
  category: filterValueSchema,
  source: z.uuid(),
  place: z.uuid(),
  location: filterValueSchema,
  q: filterValueSchema,
};

/** The form in which the filter of a published calendar is stored. Refuses unknown fields. */
export const eventFilterSchema: z.ZodType<EventFilter> = z.strictObject(
  Object.fromEntries(
    filterFields.flatMap((field) => [
      [field, values(fieldSchemas[field]).optional()],
      [`-${field}`, values(fieldSchemas[field]).optional()],
    ]),
  ),
);

/** One field of a filter: an event has to fit it or, if `exclude` is set, must not. */
export interface FilterClause {
  field: FilterField;
  exclude: boolean;
  values: string[];
}

/** The parts of several filters that an event has to fulfil together. */
export function filterClauses(filters: readonly EventFilter[]): FilterClause[] {
  return filters.flatMap((filter) =>
    filterFields.flatMap((field) =>
      ([field, `-${field}`] as const).flatMap((key) => {
        const wanted = filter[key];
        return wanted ? [{ field, exclude: key !== field, values: wanted }] : [];
      }),
    ),
  );
}
