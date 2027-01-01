import { ADDRESS_QUEUE, type AddressJob, type AddressResult } from "@calmeleon/db";
import type { PgBoss } from "pg-boss";

import type { Geocoder } from "./geocoder.ts";

/** More than Google may take. */
const EXPIRY_SECONDS = 30;

export interface GeocodeJobDependencies {
  boss: PgBoss;
  geocode: Geocoder;
  signal: AbortSignal;
  pollingIntervalSeconds?: number;
}

/** Looks up addresses for the website, which must neither reach the internet nor have the key. */
export async function startGeocodeJobs({
  boss,
  geocode,
  signal,
  pollingIntervalSeconds = 1,
}: GeocodeJobDependencies): Promise<void> {
  // Somebody waits for the answer, so nothing is repeated or kept.
  await boss.createQueue(ADDRESS_QUEUE, {
    retryLimit: 0,
    expireInSeconds: EXPIRY_SECONDS,
    retentionSeconds: EXPIRY_SECONDS,
    deleteAfterSeconds: EXPIRY_SECONDS,
  });
  await boss.work<AddressJob, AddressResult | undefined>(
    ADDRESS_QUEUE,
    { pollingIntervalSeconds },
    async ([job]) => job && geocode(job.data.query, AbortSignal.any([signal, job.signal])),
  );
}
