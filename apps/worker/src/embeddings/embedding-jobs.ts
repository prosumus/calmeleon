import { type Database, EMBEDDING_QUEUE, queueEmbedding, queuePublish } from "@calmeleon/db";
import { MODEL } from "@calmeleon/ml";
import type { Logger } from "pino";
import type { PgBoss } from "pg-boss";

import { startEmbedProcess } from "./embed-process.ts";
import { updateEmbeddings } from "./update-embeddings.ts";
import { updateSimilarEvents } from "./update-similar-events.ts";
import { updateSuggestions } from "./update-suggestions.ts";

/** Where the language model is. */
export interface ModelLocation {
  directory: string;
  /** See `EmbedProcessOptions`. */
  entry: URL;
}

export interface EmbeddingJobDependencies {
  boss: PgBoss;
  database: Database;
  logger: Logger;
  signal: AbortSignal;
  model: ModelLocation;
  pollingIntervalSeconds?: number;
}

/**
 * Keeps the vectors of the published events and the suggestions up to date. It has a queue of its
 * own, so nothing that goes wrong here affects a sync or the published events.
 */
export async function startEmbeddingJobs({
  boss,
  database,
  logger,
  signal,
  model,
  pollingIntervalSeconds = 2,
}: EmbeddingJobDependencies): Promise<void> {
  await boss.createQueue(EMBEDDING_QUEUE, {
    policy: "stately",
    retryLimit: 3,
    retryDelay: 60,
    retryBackoff: true,
    heartbeatSeconds: 60,
  });
  const done = new Map<string, string>();
  await boss.work(EMBEDDING_QUEUE, { pollingIntervalSeconds }, async ([job]) => {
    if (!job) return;
    const stop = AbortSignal.any([signal, job.signal]);
    try {
      const update = await updateEmbeddings(database, MODEL.id, () =>
        startEmbedProcess({ entry: model.entry, modelDirectory: model.directory, signal: stop }),
      );
      logger.info(update, "vectors updated");
      const now = new Date();
      const options = { signal: stop, done };
      for (const suggestions of await updateSuggestions(database, MODEL.id, now, options)) {
        logger.info(suggestions, "suggestions updated");
      }
      const similar = await updateSimilarEvents(database, MODEL.id, now, options);
      if (similar) logger.info(similar, "similar events updated");
      // The run after that finds the same pairs, so this does not go in circles.
      if (similar?.changed) await queuePublish(boss);
    } catch (error) {
      if (!stop.aborted) logger.error({ err: error }, "suggestions failed");
      throw error;
    }
  });
  await queueEmbedding(boss);
}
