import { createHash } from "node:crypto";

import type { Database } from "@calmeleon/db";
import { findSimilarPairs, type PlacedEvent } from "@calmeleon/ml";

import { runInSteps } from "./run-in-steps.ts";

export interface SimilarEventsUpdate {
  kind: "duplicate";
  /** Pairs that the model finds similar, also those that rules or editors have settled. */
  pairs: number;
  /** Whether the published events have to be built again to bring the review list up to date. */
  changed: boolean;
}

/**
 * Stores which events mean the same in the eyes of the language model. The pipeline decides what
 * becomes of them, because rules and editors come first. Returns `null` if the data is the same as
 * the last time, which `done` remembers as in `updateSuggestions`.
 */
export async function updateSimilarEvents(
  database: Database,
  model: string,
  now: Date,
  { signal, done }: { signal: AbortSignal; done: Map<string, string> },
): Promise<SimilarEventsUpdate | null> {
  const { suggestions, suggestionSettings, eventEmbeddings, sourceEvents } = database;
  const kind = "duplicate";
  if (!(await suggestionSettings.get(kind)).isEnabled) {
    done.delete(kind);
    const changed = await suggestions.replaceOpen(kind, model, []);
    return changed ? { kind, pairs: 0, changed } : null;
  }

  const sources = new Map<string, string[]>();
  for (const { eventId, sourceId } of await sourceEvents.listEventSources()) {
    sources.set(eventId, [...(sources.get(eventId) ?? []), sourceId]);
  }
  const vectors = await eventEmbeddings.list(model);
  const events = new Map(
    vectors.map(({ eventId, vector }): [string, PlacedEvent] => [
      eventId,
      { vector, sources: sources.get(eventId) ?? [] },
    ]),
  );
  const slots = (await suggestions.listSharedStarts(now)).map(({ eventIds }) =>
    eventIds.filter((id) => events.has(id)),
  );

  const state = createHash("sha256")
    .update(
      JSON.stringify([
        model,
        slots,
        vectors
          .map(({ eventId, textHash }) => [eventId, textHash, sources.get(eventId)?.toSorted()])
          .toSorted(),
      ]),
    )
    .digest("hex");
  if (done.get(kind) === state) return null;

  const pairs = await runInSteps(findSimilarPairs(slots, events), signal);
  const changed = await suggestions.replaceOpen(
    kind,
    model,
    pairs.map(({ firstId, secondId, similarity }) => ({
      eventId: firstId,
      value: secondId,
      score: similarity,
      basedOn: [],
    })),
  );
  done.set(kind, state);
  return { kind, pairs: pairs.length, changed };
}
