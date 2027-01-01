import { createHash } from "node:crypto";

import type { EmbeddableEvent, StoredVector } from "@calmeleon/db";
import { eventText } from "@calmeleon/ml";

/** A text whose vector is missing, and the events that have it. */
export interface MissingText {
  text: string;
  textHash: string;
  eventIds: string[];
}

export interface EmbeddingPlan {
  /** Each text once, because many events differ only in their date. */
  missing: MissingText[];
  /** Events whose vector must not stay: withdrawn, hidden or without a title. */
  obsolete: string[];
}

/** Compares the events with the stored vectors. Nothing is missing while text and model stay. */
export function planEmbeddings(
  model: string,
  events: readonly EmbeddableEvent[],
  stored: readonly StoredVector[],
): EmbeddingPlan {
  const hashes = new Map(
    stored.filter((row) => row.model === model).map(({ eventId, textHash }) => [eventId, textHash]),
  );
  const missing = new Map<string, MissingText>();
  for (const event of events) {
    const text = eventText(event);
    if (text === null) continue;
    const textHash = createHash("sha256").update(text).digest("hex");
    const isCurrent = hashes.get(event.id) === textHash;
    hashes.delete(event.id);
    if (isCurrent) continue;
    const same = missing.get(textHash);
    if (same) same.eventIds.push(event.id);
    else missing.set(textHash, { text, textHash, eventIds: [event.id] });
  }
  return { missing: [...missing.values()], obsolete: [...hashes.keys()] };
}
