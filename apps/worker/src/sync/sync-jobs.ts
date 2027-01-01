import type { Database } from "@calmeleon/db";
import type { Logger } from "pino";
import type { PgBoss } from "pg-boss";

import { isDue } from "./next-sync.ts";
import type { SyncSource } from "./sync-source.ts";

/** Looks for sources that are due and queues them. */
const PLAN_QUEUE = "plan-syncs";
/** Synchronises one source. */
export const SYNC_QUEUE = "sync-source";

export interface SyncJob {
  sourceId: string;
  /** See `SyncOptions`. */
  acceptedRemovals?: number;
}

/** Queues a sync, unless one is already waiting or running; then it returns `false`. */
export async function queueSync(boss: PgBoss, job: SyncJob): Promise<boolean> {
  return (await boss.send(SYNC_QUEUE, job, { singletonKey: job.sourceId })) !== null;
}

export interface SyncJobDependencies {
  boss: PgBoss;
  database: Database;
  syncSource: SyncSource;
  logger: Logger;
  /** Called after a run that stored something new. */
  onChange: () => Promise<void>;
  /** Ends downloads on shutdown. */
  signal: AbortSignal;
  now?: () => Date;
  /** How many sources one worker synchronises at the same time. */
  concurrency?: number;
  pollingIntervalSeconds?: number;
}

/** Runs each source at its interval. Any number of workers can do this on the same database. */
export async function startSyncJobs({
  boss,
  database,
  syncSource,
  logger,
  onChange,
  signal,
  now = () => new Date(),
  concurrency = 4,
  pollingIntervalSeconds = 2,
}: SyncJobDependencies): Promise<void> {
  // "exclusive" allows one waiting or running job per source, across all workers.
  await boss.createQueue(PLAN_QUEUE, { policy: "exclusive", retryLimit: 0 });
  await boss.createQueue(SYNC_QUEUE, {
    policy: "exclusive",
    // A failed download ends its job normally; the next one follows from the run history. Only
    // jobs that were interrupted are retried. The heartbeat notices a worker that died.
    retryLimit: 5,
    heartbeatSeconds: 30,
  });

  await boss.work<SyncJob>(
    SYNC_QUEUE,
    { localConcurrency: concurrency, pollingIntervalSeconds },
    async ([job]) => {
      if (!job) return;
      const { sourceId, acceptedRemovals } = job.data;
      const stop = AbortSignal.any([signal, job.signal]);
      stop.throwIfAborted();
      const run = await syncSource(sourceId, {
        signal: stop,
        ...(acceptedRemovals !== undefined && { acceptedRemovals }),
      });
      if (run?.outcome === "succeeded" && run.added + run.changed + run.removed > 0) {
        await onChange();
      }
      // Throwing returns the job to the queue, for another worker or for the time after the restart.
      if (run?.outcome === "failed") stop.throwIfAborted();
    },
  );

  await boss.work(PLAN_QUEUE, { pollingIntervalSeconds }, async () => {
    const at = now();
    const due = (await database.sources.listSchedules()).filter((source) => isDue(source, at));
    for (const { id } of due) await queueSync(boss, { sourceId: id });
    if (due.length > 0) logger.info({ sources: due.length }, "syncs planned");
  });
  await boss.schedule(PLAN_QUEUE, "* * * * *");
  await boss.send(PLAN_QUEUE); // Do not wait for the next full minute.
}
