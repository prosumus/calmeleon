import {
  type Access,
  type Address,
  type AddressOrigin,
  authorize,
  placeChains,
} from "@calmeleon/core";
import type { AddressResult, Database, JobQueue } from "@calmeleon/db";

import { NotFoundError } from "./errors.ts";

/** Whether the worker has a key for Google. */
export const canLookUpAddresses = (): boolean => process.env["ADDRESS_LOOKUP"] === "google";

export type AddressOwner = { placeId: string } | { unitId: string };

/** Asks Google for the address of a place or a unit that the user may change. */
export async function lookUpAddress(
  database: Database,
  access: Access,
  queue: JobQueue,
  { address, ...owner }: AddressOwner & Pick<Address, "address">,
): Promise<AddressResult> {
  if ("unitId" in owner) {
    const unit = await database.orgUnits.get(owner.unitId);
    if (!unit) throw new NotFoundError("The unit does not exist");
    authorize(access, "update", { type: "OrgUnit", id: unit.id, parentId: unit.parentId });
    return queue.lookUpAddress({ query: address ?? unit.name });
  }
  authorize(access, "update", { type: "Place" });
  const chain = placeChains(await database.places.list()).get(owner.placeId);
  if (!chain) throw new NotFoundError("The place does not exist");
  // The address of a place is only street and number, so Google needs the town.
  const around = chain.filter(({ kind }) => kind === "city" || kind === "country");
  const names = around.map(({ name }) => name);
  return queue.lookUpAddress({ query: [address ?? chain[0]!.name, ...names].join(", ") });
}

/**
 * Completes changes of an address: coordinates and links that are not said to be from Google were
 * entered by hand. Pass only what differs from before.
 */
export function withOrigin<T extends Partial<Address & AddressOrigin>>(
  changes: T,
): T & Partial<AddressOrigin> {
  const isMoved = changes.latitude !== undefined || changes.longitude !== undefined;
  return {
    ...(isMoved && { coordinatesFromGoogle: false }),
    ...((isMoved || changes.mapUrl !== undefined) && { googlePlaceId: null }),
    ...changes,
  };
}
