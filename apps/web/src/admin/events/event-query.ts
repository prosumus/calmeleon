import type { EventSelection } from "@calmeleon/db";
import { z } from "zod";

import { adminAreaPath } from "../areas.ts";

/** The selections in the order shown. */
export const selections = [
  "upcoming",
  "corrected",
  "source-changed",
  "without-unit",
  "without-place",
  "all",
] as const satisfies EventSelection[];

const schema = z.object({
  q: z.string().trim().max(200).catch(""),
  show: z.enum(selections).catch("upcoming"),
  page: z.coerce.number().int().min(1).max(100_000).catch(1),
});

/** Which events the list shows, as it stands in the address. */
export type EventListQuery = z.infer<typeof schema>;

/** Reads the address. What is missing or wrong counts as not given. */
export const readEventListQuery = (parameters: unknown): EventListQuery => schema.parse(parameters);

export function eventListPath({ q, show, page }: EventListQuery): string {
  const parameters = new URLSearchParams({
    ...(q && { q }),
    ...(show !== "upcoming" && { show }),
    ...(page > 1 && { page: String(page) }),
  }).toString();
  return adminAreaPath("events") + (parameters && `?${parameters}`);
}
