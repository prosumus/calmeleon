import { parseFeed } from "@calmeleon/core";
import { FEED_TEST_QUEUE, type FeedTestJob, type FeedTestResult } from "@calmeleon/db";
import type { Logger } from "pino";
import type { PgBoss } from "pg-boss";

import type { FetchFeed } from "../feed/fetch-feed.ts";
import { describeError } from "./sync-source.ts";

const SAMPLES = 5;
/** More than a download may take. */
const EXPIRY_SECONDS = 60;

export interface FeedTestJobDependencies {
  boss: PgBoss;
  fetchFeed: FetchFeed;
  logger: Logger;
  signal: AbortSignal;
  pollingIntervalSeconds?: number;
}

/** Tries out links for the website, which must not reach the internet itself. Stores nothing. */
export async function startFeedTestJobs({
  boss,
  fetchFeed,
  logger,
  signal,
  pollingIntervalSeconds = 2,
}: FeedTestJobDependencies): Promise<void> {
  // Somebody waits for the answer, so nothing is repeated or kept. The link can be private.
  await boss.createQueue(FEED_TEST_QUEUE, {
    retryLimit: 0,
    expireInSeconds: EXPIRY_SECONDS,
    retentionSeconds: EXPIRY_SECONDS,
    deleteAfterSeconds: EXPIRY_SECONDS,
  });
  await boss.work<FeedTestJob, FeedTestResult | undefined>(
    FEED_TEST_QUEUE,
    { localConcurrency: 4, pollingIntervalSeconds },
    async ([job]) => {
      if (!job) return;
      const { url, timeZone } = job.data;
      try {
        const download = await fetchFeed(url, { signal: AbortSignal.any([signal, job.signal]) });
        // Without validators, the server cannot answer "unchanged".
        const text = download.status === "downloaded" ? download.text : "";
        const { name, events, problems } = parseFeed(text, { defaultTimeZone: timeZone });
        return {
          ok: true,
          name,
          events: events.length,
          skipped: problems.filter(({ skipped }) => skipped).length,
          samples: events.slice(0, SAMPLES).map(({ title, time }) => ({ title, time })),
        };
      } catch (error) {
        return { ok: false, error: describeError(error, logger) };
      }
    },
  );
}
