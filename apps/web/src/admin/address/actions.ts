"use server";

import type { AddressResult } from "@calmeleon/db";
import { z } from "zod";

import { lookUpAddress } from "../../server/address-lookup.ts";
import { requireSession } from "../../server/current-user.ts";
import { type ActionState, runAction } from "../action.ts";
import { adminAreaPath } from "../areas.ts";
import { addressForm } from "./address-input.ts";

const address = addressForm.address;
const Lookup = z.union([
  z.object({ placeId: z.uuid(), address }),
  z.object({ unitId: z.uuid(), address }),
]);

/** Looks up what is in the form of a place or a unit, and changes nothing. */
export async function lookUpAddressAction(form: FormData): Promise<ActionState<AddressResult>> {
  const entries = Object.fromEntries(form);
  const session = await requireSession(adminAreaPath("unitId" in entries ? "units" : "places"));
  return runAction(() =>
    lookUpAddress(session.database, session.access, session.queue, Lookup.parse(entries)),
  );
}
