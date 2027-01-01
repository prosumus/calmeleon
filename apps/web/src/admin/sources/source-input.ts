import { ianaName } from "@calmeleon/core";
import { normaliseFeedUrl } from "@calmeleon/db";
import { z } from "zod";

import { names } from "../names.ts";
import { optionalPlace } from "../places/place-input.ts";
import { MAX_PERMISSION_LENGTH, MAX_PRIORITY, MAX_URL_LENGTH, NO_UNIT } from "./source-options.ts";

/** Turns a text into another one, and refuses it if the result is `null`. */
export const converted = (convert: (text: string) => string | null, maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .transform((text, context) => {
      const result = convert(text);
      if (result !== null) return result;
      context.addIssue("not valid");
      return z.NEVER;
    });

const optionalUnit = z.union([z.literal(NO_UNIT).transform(() => null), z.uuid()]);

/** What the form of a source sends, turned into `SourceSettings`. */
export const sourceInput = z.object({
  ...names,
  url: converted(normaliseFeedUrl, MAX_URL_LENGTH),
  ownerUnitId: optionalUnit,
  defaultUnitId: optionalUnit,
  defaultPlaceId: optionalPlace,
  // Another interval than those offered can come from the API or from an older version.
  intervalMinutes: z.coerce.number().int().min(5).max(10_080),
  priority: z.coerce.number().int().min(-MAX_PRIORITY).max(MAX_PRIORITY),
  timeZone: converted(ianaName, 100),
  publishPermission: z
    .string()
    .trim()
    .max(MAX_PERMISSION_LENGTH)
    .transform((text) => text || null),
});

/** The part of the form that a test of the link needs. */
export const sourceTestInput = sourceInput.pick({
  url: true,
  timeZone: true,
  ownerUnitId: true,
  defaultUnitId: true,
});
