import { dotProduct } from "./suggest.ts";

/**
 * From here on two texts may mean the same. The model rates many different events as high, so
 * this is a limit for what is worth a look, not for what is the same.
 */
const MIN_SAME_MEANING = 0.88;
/** An event that resembles many others, such as one of many courses, is not listed with all. */
const MAX_PAIRS_PER_EVENT = 3;

export interface PlacedEvent {
  vector: Float32Array;
  /** IDs of the sources it comes from. */
  sources: readonly string[];
}

export interface SimilarEvents {
  /** The smaller ID. */
  firstId: string;
  secondId: string;
  similarity: number;
}

/**
 * Finds events from different sources that start at the same time and seem to mean the same, the
 * most similar first. `slots` are the IDs of events with a start in common.
 */
export function* findSimilarPairs(
  slots: Iterable<readonly string[]>,
  events: ReadonlyMap<string, PlacedEvent>,
): Generator<undefined, SimilarEvents[]> {
  const seen = new Set<string>();
  const pairs: SimilarEvents[] = [];
  for (const slot of slots) {
    const ids = slot.filter((id) => events.has(id)).toSorted();
    for (const [index, firstId] of ids.entries()) {
      yield;
      const first = events.get(firstId)!;
      for (const secondId of ids.slice(index + 1)) {
        const second = events.get(secondId)!;
        if (first.sources.some((source) => second.sources.includes(source))) continue;
        const similarity = dotProduct(first.vector, second.vector);
        if (similarity < MIN_SAME_MEANING) continue;
        const key = `${firstId} ${secondId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        pairs.push({ firstId, secondId, similarity });
      }
    }
  }
  const counts = new Map<string, number>();
  const countOf = (id: string) => counts.get(id) ?? 0;
  return pairs
    .toSorted((a, b) => b.similarity - a.similarity || (keyOf(a) < keyOf(b) ? -1 : 1))
    .filter(({ firstId, secondId }) => {
      if (Math.max(countOf(firstId), countOf(secondId)) >= MAX_PAIRS_PER_EVENT) return false;
      for (const id of [firstId, secondId]) counts.set(id, countOf(id) + 1);
      return true;
    });
}

const keyOf = ({ firstId, secondId }: SimilarEvents) => `${firstId} ${secondId}`;
