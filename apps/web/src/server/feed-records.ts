import {
  type Access,
  authorize,
  createPlaceFinder,
  type FeedOrganizerData,
  type FeedPlaceData,
} from "@calmeleon/core";
import type { Database, FeedOrganizer, FeedPlace } from "@calmeleon/db";
import { publishWithin } from "@calmeleon/pipeline";

import { treeLabels, unitLabels } from "../admin/unit-labels.ts";
import { type Change, changesOf } from "./changes.ts";
import { NotFoundError } from "./errors.ts";

// Feeds name places and organisers by a UID. calmeleon keeps what they say, and admins link it to
// managed places and units. Both are for admins only, because organisers have an e-mail address
// and a phone number.

const PLACE = { type: "Place" } as const;
const ORGANIZER = { type: "FeedOrganizer" } as const;

export type FeedRecordKind = "place" | "organizer";

export interface FeedRecord<Data> {
  id: string;
  data: Data;
  updatedAt: Date;
  /** ID of the managed place or the unit. */
  targetId: string | null;
}

export interface FeedRecordDetails<Data> extends FeedRecord<Data> {
  /** What it can be linked to: IDs and names. */
  targets: [string, string][];
  /** What it probably is. */
  suggestion: string | null;
  changes: Change[];
}

const ofPlace = ({ id, placeId, updatedAt, ...data }: FeedPlace): FeedRecord<FeedPlaceData> => ({
  id,
  data,
  updatedAt,
  targetId: placeId,
});
const ofOrganizer = ({
  id,
  unitId,
  updatedAt,
  ...data
}: FeedOrganizer): FeedRecord<FeedOrganizerData> => ({ id, data, updatedAt, targetId: unitId });

/** What a record is called where people read it. */
export const recordName = ({
  name,
  shortName,
  uid,
}: Pick<FeedPlaceData, "name" | "shortName" | "uid">): string => name ?? shortName ?? uid;

export async function listFeedPlaces(
  database: Database,
  access: Access,
): Promise<FeedRecord<FeedPlaceData>[]> {
  authorize(access, "update", PLACE);
  return (await database.feedPlaces.list()).map(ofPlace);
}

export async function listFeedOrganizers(
  database: Database,
  access: Access,
): Promise<FeedRecord<FeedOrganizerData>[]> {
  authorize(access, "read", ORGANIZER);
  return (await database.feedOrganizers.list()).map(ofOrganizer);
}

/** `null` if there is no such record. */
export async function getFeedPlace(
  database: Database,
  access: Access,
  id: string,
): Promise<FeedRecordDetails<FeedPlaceData> | null> {
  authorize(access, "update", PLACE);
  const stored = await database.feedPlaces.get(id);
  if (!stored) return null;
  const places = await database.places.list();
  const texts = [stored.name, stored.shortName, stored.address].filter((text) => text !== null);
  const found = createPlaceFinder(places, [])(texts.join(", "), null);
  return {
    ...ofPlace(stored),
    targets: [...treeLabels(places)],
    suggestion: found.placeId ?? found.suggestion,
    changes: await changesOf(database, "FeedPlace", { id, name: recordName(stored) }),
  };
}

/** `null` if there is no such record. */
export async function getFeedOrganizer(
  database: Database,
  access: Access,
  id: string,
): Promise<FeedRecordDetails<FeedOrganizerData> | null> {
  authorize(access, "read", ORGANIZER);
  const stored = await database.feedOrganizers.get(id);
  if (!stored) return null;
  const units = await database.orgUnits.list();
  const fold = (text: string) => text.normalize().trim().toLowerCase();
  const sameName = units.filter(({ name }) => stored.name && fold(name) === fold(stored.name));
  return {
    ...ofOrganizer(stored),
    targets: [...unitLabels(units)],
    suggestion: sameName.length === 1 ? sameName[0]!.id : null,
    changes: await changesOf(database, "FeedOrganizer", { id, name: recordName(stored) }),
  };
}

export interface FeedRecordLink {
  id: string;
  /** `null` removes the link. */
  targetId: string | null;
}

/** Says which managed place the events with this UID get. */
export async function linkFeedPlace(
  database: Database,
  access: Access,
  { id, targetId }: FeedRecordLink,
  now: Date,
): Promise<void> {
  authorize(access, "update", PLACE);
  await database.transaction(async (repositories) => {
    const { events, places, feedPlaces, auditLog } = repositories;
    await events.lock();
    if (targetId !== null && !(await places.get(targetId))) {
      throw new NotFoundError("The place does not exist");
    }
    const record = await feedPlaces.link(id, targetId);
    if (!record) throw new NotFoundError("The record does not exist");
    await auditLog.record({
      actorId: access.userId,
      action: targetId === null ? "feed-place.unlinked" : "feed-place.linked",
      targetType: "FeedPlace",
      targetId: id,
      details: { name: recordName(record), placeId: targetId },
    });
    await publishWithin(repositories, now);
  });
}

/** Says which unit the events of this organiser get if no rule assigns one. */
export async function linkFeedOrganizer(
  database: Database,
  access: Access,
  { id, targetId }: FeedRecordLink,
  now: Date,
): Promise<void> {
  authorize(access, "update", ORGANIZER);
  await database.transaction(async (repositories) => {
    const { events, orgUnits, feedOrganizers, auditLog } = repositories;
    await events.lock();
    if (targetId !== null && !(await orgUnits.get(targetId))) {
      throw new NotFoundError("The unit does not exist");
    }
    const record = await feedOrganizers.link(id, targetId);
    if (!record) throw new NotFoundError("The record does not exist");
    await auditLog.record({
      actorId: access.userId,
      action: targetId === null ? "feed-organizer.unlinked" : "feed-organizer.linked",
      targetType: "FeedOrganizer",
      targetId: id,
      details: { name: recordName(record), unitId: targetId },
    });
    await publishWithin(repositories, now);
  });
}
