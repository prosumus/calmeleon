import { type Database, PUBLISH_QUEUE, queuePublish } from "@calmeleon/db";
import { publishEvents } from "@calmeleon/pipeline";
import type { Logger } from "pino";
import type { PgBoss } from "pg-boss";

export interface PublishJobDependencies {
  boss: PgBoss;
  database: Database;
  logger: Logger;
  now?: () => Date;
  /** Called after each run, also after one that changed nothing. */
  onPublished?: () => Promise<void>;
  pollingIntervalSeconds?: number;
}

/** Runs the rules, the search for duplicates and the merging after every change. */
export async function startPublishJobs({
  boss,
  database,
  logger,
  now = () => new Date(),
  onPublished,
  pollingIntervalSeconds = 2,
}: PublishJobDependencies): Promise<void> {
  // "stately" allows one waiting and one running job.
  await boss.createQueue(PUBLISH_QUEUE, {
    policy: "stately",
    retryLimit: 5,
    retryDelay: 10,
    heartbeatSeconds: 60,
  });
  await boss.work(PUBLISH_QUEUE, { pollingIntervalSeconds }, async () => {
    const { added, changed, withdrawn, possibleDuplicates, failures } = await publishEvents(
      database,
      now(),
    );
    logger[failures.length > 0 ? "warn" : "info"](
      {
        added: added.length,
        changed: changed.length,
        withdrawn: withdrawn.length,
        possibleDuplicates,
        failures,
      },
      "events published",
    );
    await onPublished?.();
  });
  // Also without a change now and then: a worker can die between storing events and queueing this.
  await boss.schedule(PUBLISH_QUEUE, "0 * * * *");
  await queuePublish(boss);
}
