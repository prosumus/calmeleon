import { type EventFilter, eventFilterSchema, type FilterKey, filterKeys } from "@calmeleon/core";
import { z } from "zod";

import { names } from "../names.ts";
import { filterFieldName, isTextField } from "./filter-form.ts";

const filterInput = z.unknown().transform((entries, context): EventFilter => {
  const result = eventFilterSchema.safeParse(entries);
  if (result.success) return result.data;
  for (const { path } of result.error.issues) {
    context.addIssue({ code: "custom", path: [filterFieldName(path[0] as FilterKey)] });
  }
  return z.NEVER;
});

/** Reads the filter from a form. Fields without a value are left out. */
export function parseFilter(form: FormData): EventFilter {
  const entries = filterKeys.flatMap((key) => {
    const texts = form
      .getAll(filterFieldName(key))
      .filter((value) => typeof value === "string")
      .flatMap((value) => (isTextField(key) ? value.split(/\r?\n/) : [value]))
      .map((value) => value.trim());
    const values = [...new Set(texts)].filter((value) => value !== "");
    return values.length > 0 ? [[key, values]] : [];
  });
  return filterInput.parse(Object.fromEntries(entries));
}

/** The other settings of a calendar. */
export const calendarInput = z.object({ name: names.name, ownerUnitId: z.uuid() });

/** The link, which is chosen once. */
export const calendarSlugInput = z.object({ slug: names.slug });
