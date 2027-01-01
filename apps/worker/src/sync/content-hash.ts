import { createHash } from "node:crypto";

import type { SourceEvent } from "@calmeleon/core";

/**
 * Changes whenever the event does. `raw` does not count, because many servers write a new
 * `DTSTAMP` into it at every request.
 */
export function contentHash(event: SourceEvent): string {
  return createHash("sha256")
    .update(JSON.stringify({ ...event, raw: undefined }, sortKeys))
    .digest("hex");
}

/** Makes the text independent of the order in which the parser sets the fields. */
function sortKeys(_key: string, value: unknown): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)));
}
