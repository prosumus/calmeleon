import type { Database } from "@calmeleon/db";
import type { Logger } from "pino";
import type { PgBoss } from "pg-boss";

import { updateAllOccurrences } from "./update-occurrences.ts";

export const OCCURRENCE_QUEUE = "update-occurrences";

export interface OccurrenceJobDependencies {
  boss: PgBoss;
  database: Database;
  logger: Logger;
  signal: AbortSignal;
  pollingIntervalSeconds?: number;
}

/** Moves the window of stored occurrences forward, every night. */
export async function startOccurrenceJobs({
  boss,
  database,
  logger,
  signal,
  pollingIntervalSeconds = 2,
}: OccurrenceJobDependencies): Promise<void> {
  await boss.createQueue(OCCURRENCE_QUEUE, {
    policy: "exclusive",
    retryLimit: 5,
    retryDelay: 60,
    heartbeatSeconds: 30,
  });
  await boss.work(OCCURRENCE_QUEUE, { pollingIntervalSeconds }, async ([job]) => {
    if (!job) return;
    const events = await updateAllOccurrences(database, new Date(), {
      signal: AbortSignal.any([signal, job.signal]),
    });
    logger.info({ events }, "occurrences updated");
  });
  // After midnight in UTC, when the window moves. A night without a worker is made up for.
  await boss.schedule(OCCURRENCE_QUEUE, "15 0 * * *", null, { tz: "UTC", missed: "once" });
}
