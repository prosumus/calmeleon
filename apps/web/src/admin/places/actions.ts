"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireSession, type Session } from "../../server/current-user.ts";
import { decidePlaceText, undoPlaceText } from "../../server/place-texts.ts";
import { createPlaces, deletePlace, updatePlace } from "../../server/places.ts";
import { type ActionState, runAction } from "../action.ts";
import { adminAreaPath } from "../areas.ts";
import { NewPlaces, PlaceMove, PlaceSettings, PlaceText } from "./place-input.ts";

const path = adminAreaPath("places");

async function change(
  form: FormData,
  work: (session: Session, entries: Record<string, unknown>) => Promise<unknown>,
): Promise<ActionState> {
  const session = await requireSession(path);
  const state = await runAction(async () => {
    await work(session, Object.fromEntries(form));
    return undefined;
  });
  revalidatePath(path, "layout");
  return state;
}

export async function createPlacesAction(_: ActionState, form: FormData): Promise<ActionState> {
  return change(form, ({ database, access, queue }, entries) =>
    createPlaces(database, access, queue, NewPlaces.parse(entries)),
  );
}

export async function updatePlaceAction(_: ActionState, form: FormData): Promise<ActionState> {
  return change(form, ({ database, access, queue }, entries) => {
    const { placeId, settings } = PlaceSettings.parse(entries);
    return updatePlace(database, access, queue, placeId, settings);
  });
}

export async function movePlaceAction(_: ActionState, form: FormData): Promise<ActionState> {
  return change(form, ({ database, access, queue }, entries) => {
    const { placeId, parentId } = PlaceMove.parse(entries);
    return updatePlace(database, access, queue, placeId, { parentId });
  });
}

/** Says which place a text means, or that it means none. */
export async function decidePlaceTextAction(_: ActionState, form: FormData): Promise<ActionState> {
  return change(form, ({ database, access }, entries) =>
    decidePlaceText(database, access, PlaceText.parse(entries), new Date()),
  );
}

export async function undoPlaceTextAction(_: ActionState, form: FormData): Promise<ActionState> {
  return change(form, ({ database, access }, { id }) =>
    undoPlaceText(database, access, z.uuid().parse(id), new Date()),
  );
}

export async function deletePlaceAction(_: ActionState, form: FormData): Promise<ActionState> {
  const state = await change(form, ({ database, access, queue }, { id }) =>
    deletePlace(database, access, queue, z.uuid().parse(id)),
  );
  if (!state.error) redirect(path);
  return state;
}
