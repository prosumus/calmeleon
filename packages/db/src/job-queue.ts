import { setTimeout as sleep } from "node:timers/promises";

import type { SourceEvent } from "@calmeleon/core";
import { PgBoss } from "pg-boss";

// What the website and the worker agree on. The worker creates the queues and does the jobs.

/** Synchronises one source. */
export const SYNC_QUEUE = "sync-source";

export interface SyncJob {
  sourceId: string;
  /** Confirms a held run: as many events as it reported in `removed` may vanish. */
  acceptedRemovals?: number;
}

/** Queues a sync, unless one is already waiting or running; then it returns `false`. */
export async function queueSync(boss: PgBoss, job: SyncJob): Promise<boolean> {
  return (await boss.send(SYNC_QUEUE, job, { singletonKey: job.sourceId })) !== null;
}

/** Derives the published events anew from everything that is stored. */
export const PUBLISH_QUEUE = "publish-events";

/**
 * Queues a run. Several calls while one is waiting need only that one. One that is already running
 * may have read the data before the change, so another one follows it.
 */
export async function queuePublish(boss: PgBoss): Promise<void> {
  await boss.send(PUBLISH_QUEUE);
}

/** Computes missing vectors of published events, and from all of them the suggestions. */
export const EMBEDDING_QUEUE = "embed-events";

/** Queues a run, as `queuePublish` does. Without the language model, nobody does it. */
export async function queueEmbedding(boss: PgBoss): Promise<void> {
  await boss.send(EMBEDDING_QUEUE);
}

/** Downloads and reads a feed without storing anything. Only the worker may reach the internet. */
export const FEED_TEST_QUEUE = "test-feed";

export interface FeedTestJob {
  /** Can contain a private token, so the job is deleted as soon as it is done. */
  url: string;
  timeZone: string;
}

export type FeedTestResult =
  | {
      ok: true;
      /** Name the calendar gives itself. */
      name: string | null;
      events: number;
      /** Faulty events that would be left out. */
      skipped: number;
      /** The first events of the file. */
      samples: Pick<SourceEvent, "title" | "time">[];
    }
  /** `error` starts with a stable code, like that of a sync. */
  | { ok: false; error: string };

/** The worker has not prepared the queue yet, or the database cannot be reached. */
export class JobQueueUnavailableError extends Error {
  override name = "JobQueueUnavailableError";
}

/** Sends jobs to the worker. */
export interface JobQueue {
  /** See `queueSync`. */
  requestSync(job: SyncJob): Promise<boolean>;
  /** See `queuePublish`. Call it after the transaction that changed something. */
  requestPublish(): Promise<void>;
  /** See `queueEmbedding`. */
  requestSuggestions(): Promise<void>;
  /** Waits for the answer. Without one in time, the error is `no-answer`. */
  testFeed(job: FeedTestJob): Promise<FeedTestResult>;
  close(): Promise<void>;
}

export interface JobQueueOptions {
  url: string;
  onError: (error: Error) => void;
  /** Longer than a download may take. */
  testTimeoutMs?: number;
}

/** Opens the queue for sending only. It connects on first use. */
export function openJobQueue({ url, onError, testTimeoutMs = 45_000 }: JobQueueOptions): JobQueue {
  let started: Promise<PgBoss> | undefined;

  async function start(): Promise<PgBoss> {
    const boss = new PgBoss({
      connectionString: url,
      application_name: "calmeleon-web",
      max: 2,
      // The worker creates the tables, maintains them and runs the schedules.
      migrate: false,
      supervise: false,
      schedule: false,
    });
    // Without a listener, a short interruption of the database would end the process.
    boss.on("error", onError);
    try {
      return await boss.start();
    } catch (error) {
      started = undefined; // The worker may be there at the next attempt.
      await boss.stop();
      throw error;
    }
  }

  async function use<T>(work: (boss: PgBoss) => Promise<T>): Promise<T> {
    try {
      return await work(await (started ??= start()));
    } catch (error) {
      throw new JobQueueUnavailableError("The job queue cannot be used", { cause: error });
    }
  }

  return {
    requestSync: (job) => use((boss) => queueSync(boss, job)),

    requestPublish: () => use(queuePublish),

    requestSuggestions: () => use(queueEmbedding),

    testFeed: (job) =>
      use(async (boss) => {
        const id = await boss.send(FEED_TEST_QUEUE, job);
        if (id === null) throw new Error("The job was not queued");
        try {
          const deadline = Date.now() + testTimeoutMs;
          while (Date.now() < deadline) {
            const [stored] = await boss.findJobs(FEED_TEST_QUEUE, { id });
            if (stored?.state === "completed") return stored.output as FeedTestResult;
            if (!stored || stored.state === "failed") {
              return { ok: false, error: "internal-error: The test failed" };
            }
            await sleep(300);
          }
          return { ok: false, error: "no-answer: The worker did not answer in time" };
        } finally {
          await boss.deleteJob(FEED_TEST_QUEUE, id);
        }
      }),

    async close() {
      const boss = await started?.catch(() => undefined);
      await boss?.stop();
    },
  };
}
