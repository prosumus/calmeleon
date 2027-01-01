import { z } from "zod";

/** Days a token can be valid for, as offered in the form; `null` for no end. */
export const validities = [30, 90, 365, null] as const;

export const UNLIMITED = "unlimited";

const values = validities.map((days) => (days === null ? UNLIMITED : String(days)));

/** What the form sends, turned into the input of `createApiToken`. */
export const tokenForm = (now: Date) =>
  z
    .object({ name: z.string().trim().min(1).max(100), validity: z.enum(values) })
    .transform(({ name, validity }) => ({
      name,
      expiresAt:
        validity === UNLIMITED ? null : new Date(now.getTime() + Number(validity) * 86_400_000),
    }));
