import type { FilterField, FilterKey } from "@calmeleon/core";

// Only types come from the core here, because browsers would load all of it.

/** The fields in the order of the form. */
export const formFields = Object.keys({
  unit: true,
  category: true,
  source: true,
  place: true,
  location: true,
  q: true,
} satisfies Record<FilterField, true>) as FilterField[];

/** Name of the form field for a part of the filter. */
export const filterFieldName = (key: FilterKey) => `filter.${key}`;

/** Parts of the filter that are written as text, with one value per line. */
export const isTextField = (key: FilterKey) => /^-?(location|q)$/.test(key);
