import type { LookedUpAddress } from "@calmeleon/core";
import {
  type AddressResult,
  type Database,
  FEED_ADDRESS_QUEUE,
  queueFeedAddresses,
} from "@calmeleon/db";
import type { PgBoss } from "pg-boss";
import type { Logger } from "pino";

import type { Geocoder } from "./geocoder.ts";

/** Google limits the queries of a day, and people need some for themselves. */
const MAX_PER_DAY = 200;

export interface FeedAddressJobDependencies {
  boss: PgBoss;
  database: Database;
  geocode: Geocoder;
  logger: Logger;
  signal: AbortSignal;
  /** Called if there are new answers. */
  onAnswered: () => Promise<void>;
  now?: () => Date;
  maxPerDay?: number;
  pollingIntervalSeconds?: number;
}

/**
 * Looks up the addresses from feeds whose town or country is not clear. Each of them once: the
 * answer is stored, also if there is none.
 */
export async function startFeedAddressJobs({
  boss,
  database: { addressQueries },
  geocode,
  logger,
  signal,
  onAnswered,
  now = () => new Date(),
  maxPerDay = MAX_PER_DAY,
  pollingIntervalSeconds = 2,
}: FeedAddressJobDependencies): Promise<void> {
  await boss.createQueue(FEED_ADDRESS_QUEUE, {
    policy: "stately",
    retryLimit: 0,
    heartbeatSeconds: 60,
  });
  await boss.work(FEED_ADDRESS_QUEUE, { pollingIntervalSeconds }, async () => {
    const yesterday = new Date(now().getTime() - 24 * 60 * 60 * 1_000);
    const left = maxPerDay - (await addressQueries.countAnsweredSince(yesterday));
    const open = left > 0 ? await addressQueries.listOpen(left) : [];
    let answered = 0;
    for (const query of open) {
      if (signal.aborted) break;
      const result = await geocode(query, signal);
      // Nothing is wrong with the query, so it waits for the next run.
      if (!result.ok) break;
      await addressQueries.answer(query, certainAddress(result), now());
      answered += 1;
    }
    if (answered === 0) return;
    logger.info({ answered, open: open.length - answered }, "addresses of feeds looked up");
    await onAnswered();
  });
  await queueFeedAddresses(boss);
}

/** The first result, if it is complete and all results are in the same town. */
export function certainAddress({
  found,
}: Extract<AddressResult, { ok: true }>): LookedUpAddress | null {
  const complete = found.flatMap(({ city, country, ...rest }) =>
    city !== null && country !== null ? [{ city, country, ...rest }] : [],
  );
  const [first] = complete;
  if (!first || first.isPartial) return null;
  const { city, country, street, position, googlePlaceId, mapUrl } = first;
  if (complete.some((each) => each.city !== city || each.country !== country)) return null;
  // Who may not keep the coordinates of Google may not keep its addresses either.
  return { city, country, street: position && street, position, googlePlaceId, mapUrl };
}
