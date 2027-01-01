import { z } from "zod";

import { MAX_NAME_LENGTH, SLUG_PATTERN } from "./slug.ts";

/** The fields that sources, units and calendars have in common. */
export const names = {
  name: z.string().trim().min(1).max(MAX_NAME_LENGTH),
  slug: z
    .string()
    .trim()
    .max(MAX_NAME_LENGTH)
    .regex(new RegExp(`^${SLUG_PATTERN}$`)),
};
