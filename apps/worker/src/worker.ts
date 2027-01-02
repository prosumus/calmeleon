import { DEFAULT_TIME_ZONE } from "@calmeleon/core";
import { openDatabase, queueEmbedding, queueFeedAddresses, queuePublish } from "@calmeleon/db";
import { PgBoss } from "pg-boss";
import type { Logger } from "pino";

import { type ModelLocation, startEmbeddingJobs } from "./embeddings/embedding-jobs.ts";
import { createFeedFetcher, type FetchFeed } from "./feed/fetch-feed.ts";
import { startFeedAddressJobs } from "./geocoding/feed-address-jobs.ts";
import { startGeocodeJobs } from "./geocoding/geocode-jobs.ts";
import { createGeocoder, type GeocoderOptions } from "./geocoding/geocoder.ts";
import { createMetrics, type Metrics } from "./metrics.ts";
import { startOccurrenceJobs } from "./occurrences/occurrence-jobs.ts";
import { startFeedTestJobs } from "./sync/feed-test-jobs.ts";
import { startPublishJobs } from "./publish/publish-jobs.ts";
import { startSyncJobs } from "./sync/sync-jobs.ts";
import { createSourceSync } from "./sync/sync-source.ts";

export interface Worker {
  /**
   * Stops downloads, whose jobs go back to the queue, lets everything else finish and releases all
   * connections. Safe to call more than once.
   */
  stop(): Promise<void>;
  readMetrics: Metrics["read"];
}

export interface WorkerOptions {
  logger: Logger;
  databaseUrl: string;
  fetchFeed?: FetchFeed;
  /** Without it, there are no suggestions, and everything else works. */
  model?: ModelLocation | undefined;
  /** Without it, nobody can look up addresses. */
  geocoding?: Omit<GeocoderOptions, "logger"> | undefined;
  /** How often the queue is checked for jobs. */
  pollingIntervalSeconds?: number;
}

/** Less than the 30 seconds Kubernetes gives a container to end. */
const STOP_TIMEOUT_MS = 20_000;

/** Connects to the database and starts to work on jobs. */
export async function startWorker({
  logger,
  databaseUrl,
  fetchFeed = createFeedFetcher(),
  model,
  geocoding,
  pollingIntervalSeconds,
}: WorkerOptions): Promise<Worker> {
  const database = openDatabase({ url: databaseUrl, log: logger });
  // pg-boss creates and updates its tables itself, in the schema "pgboss".
  const boss = new PgBoss({ connectionString: databaseUrl, application_name: "calmeleon-worker" });
  // Without a listener, a short interruption of the database would end the process.
  boss.on("error", (error) => logger.error({ err: error }, "job queue failed"));
  boss.on("warning", (warning) => logger.warn({ warning }, "job queue warns"));

  const metrics = createMetrics({ database, boss });
  const syncSource = createSourceSync({ database, fetchFeed, logger });

  const stopping = new AbortController();
  let stopped: Promise<void> | undefined;
  const stop = () =>
    (stopped ??= (async () => {
      stopping.abort();
      await boss.stop({ timeout: STOP_TIMEOUT_MS });
      await database.close();
      logger.info("worker stopped");
    })());

  try {
    await boss.start();
    const shared = {
      boss,
      database,
      logger,
      signal: stopping.signal,
      ...(pollingIntervalSeconds !== undefined && { pollingIntervalSeconds }),
    };
    const geocode = geocoding && createGeocoder({ ...geocoding, logger });
    if (model) await startEmbeddingJobs({ ...shared, model });
    if (geocode) {
      await startGeocodeJobs({ ...shared, geocode });
      await startFeedAddressJobs({ ...shared, geocode, onAnswered: () => queuePublish(boss) });
    }
    await startPublishJobs({
      ...shared,
      onPublished: async () => {
        if (model) await queueEmbedding(boss);
        if (geocode) await queueFeedAddresses(boss);
      },
    });
    await startSyncJobs({
      ...shared,
      syncSource: async (...job) => {
        const run = await syncSource(...job);
        if (run) metrics.countRun(run);
        return run;
      },
      onChange: () => queuePublish(boss),
    });
    await startFeedTestJobs({ ...shared, fetchFeed });
    await startOccurrenceJobs(shared);
  } catch (error) {
    await stop();
    throw error;
  }
  logger.info(
    {
      defaultTimeZone: DEFAULT_TIME_ZONE,
      suggestions: Boolean(model),
      geocoding: Boolean(geocoding),
    },
    "worker started",
  );
  return { stop, readMetrics: () => metrics.read() };
}
