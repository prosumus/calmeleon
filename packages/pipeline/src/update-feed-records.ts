import { collectFeedRecords } from "@calmeleon/core";
import type { FeedOrganizer, OrgUnit, Place, Repositories } from "@calmeleon/db";

import { contactOf } from "./create-from-feeds.ts";
import type { StoredInput } from "./load-input.ts";

/**
 * Brings the places and organisers that feeds name by a UID up to date. They stay when no event
 * names them any more, and what they are linked to is not touched.
 */
export async function updateFeedRecords(
  repositories: Repositories,
  { events, sources, knownFeedRecords }: StoredInput,
): Promise<void> {
  const { feedPlaces, feedOrganizers } = repositories;
  const { places, organizers } = collectFeedRecords(
    events,
    new Map(sources.map(({ slug, priority }) => [slug, priority])),
  );
  const known = new Map(knownFeedRecords.organizers.map((each) => [each.uid, each]));
  for (const place of changed(places, knownFeedRecords.places)) await feedPlaces.save(place);
  for (const organizer of changed(organizers, knownFeedRecords.organizers)) {
    const before = known.get(organizer.uid);
    const after = await feedOrganizers.save(organizer);
    if (before) await updateContact(repositories, before, after);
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

/**
 * Passes new contact data on to the unit and the place that were made from an organiser. What a
 * person has changed there stays.
 */
async function updateContact(
  { orgUnits, places }: Repositories,
  before: FeedOrganizer,
  after: FeedOrganizer,
): Promise<void> {
  const [old, current] = [contactOf(before), contactOf(after)];
  const changesOf = (target: OrgUnit | Place | null) =>
    Object.fromEntries(
      (["email", "phone", "website"] as const).flatMap((field) =>
        target && target[field] === old[field] && current[field] !== old[field]
          ? [[field, current[field]]]
          : [],
      ),
    );
  if (after.unitLink === "created" && after.unitId !== null) {
    const changes = changesOf(await orgUnits.get(after.unitId));
    if (Object.keys(changes).length > 0) await orgUnits.update(after.unitId, changes);
  }
  if (after.placeLink === "created" && after.placeId !== null) {
    const changes = changesOf(await places.get(after.placeId));
    if (Object.keys(changes).length > 0) await places.update(after.placeId, changes);
  }
}
