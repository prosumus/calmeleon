"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireSession, type Session } from "../../server/current-user.ts";
import { createUnit, deleteUnit, moveUnit, renameUnit, updateUnit } from "../../server/units.ts";
import { type ActionState, runAction } from "../action.ts";
import { addressForm, contactForm, readAddress } from "../address/address-input.ts";
import { adminAreaPath } from "../areas.ts";
import { names } from "../names.ts";
import { TOP } from "./unit-options.ts";

const path = adminAreaPath("units");

const parentId = z.union([z.literal(TOP).transform(() => null), z.uuid()]);
const NewUnit = z.object({ ...names, parentId });
const Names = z.object({ ...names, unitId: z.uuid() });
const UnitAddress = z
  .object({ ...addressForm, ...contactForm, unitId: z.uuid() })
  .transform(({ unitId, email, phone, website, ...address }) => ({
    unitId,
    address: {
      ...readAddress(address),
      ...(email !== undefined && { email }),
      ...(phone !== undefined && { phone }),
      ...(website !== undefined && { website }),
    },
  }));
const Move = z.object({ unitId: z.uuid(), parentId });

async function change<Result>(
  form: FormData,
  work: (session: Session, entries: Record<string, unknown>) => Promise<Result>,
): Promise<ActionState<Result>> {
  const session = await requireSession(path);
  const state = await runAction(() => work(session, Object.fromEntries(form)));
  revalidatePath(path, "layout");
  return state;
}

/** Adds a unit and shows it. */
export async function createUnitAction(_: ActionState, form: FormData): Promise<ActionState> {
  const { result, ...state } = await change(
    form,
    async ({ database, access }, entries) =>
      (await createUnit(database, access, NewUnit.parse(entries))).id,
  );
  if (result !== undefined) redirect(`${path}/${result}`);
  return state;
}

export async function renameUnitAction(_: ActionState, form: FormData): Promise<ActionState> {
  return change(form, async ({ database, access, queue }, entries) => {
    await renameUnit(database, access, queue, Names.parse(entries));
    return undefined;
  });
}

export async function updateUnitAddressAction(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  return change(form, async ({ database, access, queue }, entries) => {
    const { unitId, address } = UnitAddress.parse(entries);
    await updateUnit(database, access, queue, unitId, address);
    return undefined;
  });
}

export async function moveUnitAction(_: ActionState, form: FormData): Promise<ActionState> {
  return change(form, async ({ database, access, queue }, entries) => {
    await moveUnit(database, access, queue, Move.parse(entries));
    return undefined;
  });
}

export async function deleteUnitAction(_: ActionState, form: FormData): Promise<ActionState> {
  const state = await change(form, async ({ database, access, queue }, { id }) => {
    await deleteUnit(database, access, queue, z.uuid().parse(id));
    return undefined;
  });
  if (!state.error) redirect(path);
  return state;
}
