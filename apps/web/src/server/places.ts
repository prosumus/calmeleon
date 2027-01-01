import { withOrigin } from "./address-lookup.ts";
import {
  type Access,
  authorize,
  canBeBelow,
  hasAddress,
  kindsBelow,
  type PlaceKind,
  placeKinds,
} from "@calmeleon/core";
import {
  type Database,
  isStillInUse,
  isTaken,
  type JobQueue,
  type Place,
  type PlaceInput,
  type Repositories,
} from "@calmeleon/db";

import { treeLabels } from "../admin/unit-labels.ts";
import { forLog } from "./audit-details.ts";
import { type Change, changesOf } from "./changes.ts";
import { NotFoundError, PlaceInUseError, PlaceMisfitError, PlaceNameTakenError } from "./errors.ts";
import { ifPossible } from "./if-possible.ts";

// Places are shared by all units, so only admins change them. Editors choose among them.

const PLACE = { type: "Place" } as const;

export interface PlaceDetails {
  place: Place;
  /** All places, to show where this one is. */
  places: Place[];
  /** The kinds it can change to without moving anything. */
  kinds: PlaceKind[];
  /** The kinds that can be added below it. */
  kindsBelow: PlaceKind[];
  /** IDs of the places below which it can be moved. */
  moveTo: string[];
  changes: Change[];
}

export async function listPlaces(database: Database, access: Access): Promise<Place[]> {
  authorize(access, "read", PLACE);
  return database.places.list();
}

/** All places as ID and name with path, for a choice in a form. */
export async function listPlaceChoices(
  database: Database,
  access: Access,
): Promise<[string, string][]> {
  return [...treeLabels(await listPlaces(database, access))];
}

/** `null` if the place does not exist. */
export async function getPlaceDetails(
  database: Database,
  access: Access,
  id: string,
): Promise<PlaceDetails | null> {
  authorize(access, "read", PLACE);
  const places = await database.places.list();
  const place = places.find((each) => each.id === id);
  if (!place) return null;
  const [below, changes] = await Promise.all([
    database.places.listSubtreeIds(id),
    changesOf(database, "Place", place),
  ]);
  const parent = places.find((each) => each.id === place.parentId) ?? null;
  const children = places.filter(({ parentId }) => parentId === id);
  return {
    place,
    places,
    kinds: placeKinds.filter((kind) => fits(kind, parent, children)),
    kindsBelow: kindsBelow(place.kind),
    moveTo: places.flatMap((target) =>
      target.id !== place.parentId &&
      !below.includes(target.id) &&
      canBeBelow(place.kind, target.kind)
        ? [target.id]
        : [],
    ),
    changes,
  };
}

/** What an admin says about a place. What is left out of the optional part is empty. */
export type NewPlace = Pick<Place, "kind" | "name" | "parentId"> & Partial<PlaceInput>;

/** Adds places, all of them or none. */
export async function createPlaces(
  database: Database,
  access: Access,
  queue: JobQueue,
  inputs: readonly NewPlace[],
): Promise<Place[]> {
  authorize(access, "create", PLACE);
  const created = await explainRefusal(() =>
    database.transaction(async ({ places, auditLog }) => {
      await places.lock();
      const added: Place[] = [];
      for (const input of inputs) {
        const parent = input.parentId === null ? null : await requirePlace(places, input.parentId);
        const wanted = {
          address: null,
          mapUrl: null,
          latitude: null,
          longitude: null,
          aliases: [],
          ...input,
        };
        requireFit(wanted, parent, []);
        const place = await places.create(wanted);
        await auditLog.record({
          ...entry(access, "place.created", place.id),
          details: forLog(input),
        });
        added.push(place);
      }
      return added;
    }),
  );
  await ifPossible(queue.requestPublish());
  return created;
}

/** Changes what is given. A place moves with everything below it. */
export async function updatePlace(
  database: Database,
  access: Access,
  queue: JobQueue,
  id: string,
  wanted: Partial<PlaceInput>,
): Promise<void> {
  const { parentId } = wanted;
  authorize(access, "update", PLACE);
  await explainRefusal(() =>
    database.transaction(async ({ places, auditLog }) => {
      await places.lock();
      const place = await requirePlace(places, id);
      const after = { ...place, ...wanted };
      const changes = withOrigin(
        Object.fromEntries(
          Object.entries(wanted).filter(
            ([field, value]) => !isSame(place[field as keyof PlaceInput], value),
          ),
        ) as Partial<PlaceInput>,
      );
      if (Object.keys(changes).length === 0) return;
      const parent = after.parentId === null ? null : await requirePlace(places, after.parentId);
      if (parentId && (await places.listSubtreeIds(id)).includes(parentId)) {
        throw new PlaceMisfitError("A place cannot be below itself");
      }
      const children = (await places.list()).filter((each) => each.parentId === id);
      requireFit(after, parent, children);
      await places.update(id, changes);
      await auditLog.record({ ...entry(access, "place.updated", id), details: forLog(changes) });
    }),
  );
  await ifPossible(queue.requestPublish());
}

/** Deletes a place that has nothing below it. */
export async function deletePlace(
  database: Database,
  access: Access,
  queue: JobQueue,
  id: string,
): Promise<void> {
  authorize(access, "delete", PLACE);
  await explainRefusal(() =>
    database.transaction(async ({ places, auditLog }) => {
      const { name, kind } = await requirePlace(places, id);
      await places.delete(id);
      await auditLog.record({
        ...entry(access, "place.deleted", id),
        details: { name, kind },
      });
    }),
  );
  await ifPossible(queue.requestPublish());
}

async function requirePlace(places: Repositories["places"], id: string): Promise<Place> {
  const place = await places.get(id);
  if (!place) throw new NotFoundError("The place does not exist");
  return place;
}

const fits = (
  kind: PlaceKind,
  parent: Pick<Place, "kind"> | null,
  children: readonly Pick<Place, "kind">[],
) =>
  canBeBelow(kind, parent?.kind ?? null) && children.every((child) => canBeBelow(child.kind, kind));

function requireFit(
  { kind, address, latitude, mapUrl }: Pick<PlaceInput, "kind" | "address" | "latitude" | "mapUrl">,
  parent: Place | null,
  children: readonly Place[],
): void {
  if (!fits(kind, parent, children)) {
    throw new PlaceMisfitError("A place of this kind cannot be there");
  }
  if (!hasAddress(kind) && [address, latitude, mapUrl].some((value) => value !== null)) {
    throw new PlaceMisfitError("A place of this kind has no address of its own");
  }
}

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const entry = (access: Access, action: string, targetId: string) => ({
  actorId: access.userId,
  action,
  targetType: "Place",
  targetId,
});

async function explainRefusal<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (isTaken(error)) throw new PlaceNameTakenError("A place next to it has this name");
    if (isStillInUse(error)) throw new PlaceInUseError("The place is not empty");
    throw error;
  }
}
