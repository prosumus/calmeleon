import type { Database } from "@calmeleon/db";

import type { EmbedTexts } from "./embed-process.ts";
import { planEmbeddings } from "./plan-embeddings.ts";

/** Texts whose vectors are saved together. What is saved is not computed again after a stop. */
const BATCH = 200;

export interface EmbeddingUpdate {
  /** Texts that went through the model. */
  texts: number;
  /** Events that got a vector. */
  events: number;
  removed: number;
}

/**
 * Computes the vectors of events whose text or model is new, and deletes those that must not stay.
 * `open` is called only if there is something to compute.
 */
export async function updateEmbeddings(
  { eventEmbeddings }: Pick<Database, "eventEmbeddings">,
  model: string,
  open: () => AsyncDisposable & { embed: EmbedTexts },
): Promise<EmbeddingUpdate> {
  const { missing, obsolete } = planEmbeddings(
    model,
    await eventEmbeddings.listEvents(),
    await eventEmbeddings.listStored(),
  );
  // First, because a hidden event must lose its vector even if the model fails.
  await eventEmbeddings.remove(model, obsolete);
  const update = { texts: missing.length, events: 0, removed: obsolete.length };
  if (missing.length === 0) return update;

  await using process = open();
  for (let at = 0; at < missing.length; at += BATCH) {
    const batch = missing.slice(at, at + BATCH);
    const vectors = await process.embed(batch.map(({ text }) => text));
    const rows = batch.flatMap(({ eventIds, textHash }, index) =>
      eventIds.map((eventId) => ({ eventId, textHash, vector: vectors[index]! })),
    );
    await eventEmbeddings.save(model, rows);
    update.events += rows.length;
  }
  return update;
}
