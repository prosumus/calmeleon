import { collectFeedRecords } from "@calmeleon/core";
import type { Repositories } from "@calmeleon/db";

import type { StoredInput } from "./load-input.ts";

/**
 * Brings the places and organisers that feeds name by a UID up to date. They stay when no event
 * names them any more, and what an admin linked is not touched.
 */
export async function updateFeedRecords(
  { feedPlaces, feedOrganizers }: Repositories,
  { events, sources, knownFeedRecords }: StoredInput,
): Promise<void> {
  const { places, organizers } = collectFeedRecords(
    events,
    new Map(sources.map(({ slug, priority }) => [slug, priority])),
  );
  for (const place of changed(places, knownFeedRecords.places)) await feedPlaces.save(place);
  for (const organizer of changed(organizers, knownFeedRecords.organizers)) {
    await feedOrganizers.save(organizer);
  }
}

function changed<T extends { uid: string }>(wanted: readonly T[], known: readonly T[]): T[] {
  const byUid = new Map(known.map((record) => [record.uid, record]));
  return wanted.filter((record) => {
    const before = byUid.get(record.uid);
    return (
      !before || (Object.keys(record) as (keyof T)[]).some((key) => record[key] !== before[key])
    );
  });
}
