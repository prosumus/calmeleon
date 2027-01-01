import { z } from "zod";

import type { CorrectableValues } from "./corrections.ts";

/** Highest number of characters in a corrected text. */
export const CORRECTION_LIMITS = {
  title: 500,
  description: 20_000,
  location: 500,
  url: 2_000,
  organizerName: 200,
  category: 100,
} as const;

const MAX_CATEGORIES = 50;

// PostgreSQL cannot store NUL characters.
const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) => !value.includes("\0"));

const timeZone = z.string().refine((name) => {
  try {
    Temporal.Instant.fromEpochMilliseconds(0).toZonedDateTimeISO(name);
    return true;
  } catch {
    return false;
  }
});

const time = z
  .discriminatedUnion("allDay", [
    z.strictObject({
      allDay: z.literal(false),
      startsAt: z.iso.datetime({ precision: 0 }),
      endsAt: z.iso.datetime({ precision: 0 }),
      timeZone,
    }),
    z.strictObject({
      allDay: z.literal(true),
      startsOn: z.iso.date(),
      endsOn: z.iso.date(),
      timeZone,
    }),
  ])
  .refine((value) =>
    value.allDay ? value.startsOn < value.endsOn : value.startsAt <= value.endsAt,
  );

const values = z.strictObject({
  title: text(CORRECTION_LIMITS.title),
  description: text(CORRECTION_LIMITS.description).nullable(),
  location: text(CORRECTION_LIMITS.location).nullable(),
  url: z
    .url({ protocol: /^https?$/ })
    .max(CORRECTION_LIMITS.url)
    .nullable(),
  // Addresses of people are never published.
  organizerName: text(CORRECTION_LIMITS.organizerName)
    .refine((name) => !name.includes("@"))
    .nullable(),
  categories: z
    .array(text(CORRECTION_LIMITS.category))
    .max(MAX_CATEGORIES)
    .transform((names) => [...new Set(names)]),
  time,
  status: z.enum(["confirmed", "tentative", "cancelled"]),
  /** An editor can only hide an event. Undoing that shows it again. */
  visibility: z.literal("private"),
  unitId: z.uuid().nullable(),
  placeId: z.uuid().nullable(),
} satisfies Record<keyof CorrectableValues, z.ZodType>);

/** Checks the values of an editor for some fields of an event. */
export const correctionValues = values.partial();

export type CorrectionValues = z.infer<typeof correctionValues>;

/** The name of a field that can be corrected. */
export const correctionField = values.keyof();
