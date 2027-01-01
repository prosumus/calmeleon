"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createApiToken, revokeApiToken } from "../../server/api-tokens.ts";
import { requireSession } from "../../server/current-user.ts";
import { type ActionState, runAction } from "../action.ts";
import { adminAreaPath } from "../areas.ts";
import { tokenForm } from "./validity.ts";

const path = adminAreaPath("api-tokens");

/** Returns the new token, which is shown only this once. */
export async function createTokenAction(
  _: ActionState<string>,
  form: FormData,
): Promise<ActionState<string>> {
  const { database, access } = await requireSession(path);
  const state = await runAction(async () => {
    const input = tokenForm(new Date()).parse(Object.fromEntries(form));
    return (await createApiToken(database, access, input)).secret;
  });
  revalidatePath(path);
  return state;
}

export async function revokeTokenAction(_: ActionState, form: FormData): Promise<ActionState> {
  const { database, access } = await requireSession(path);
  const state = await runAction(async () => {
    await revokeApiToken(database, access, z.uuid().parse(form.get("tokenId")), new Date());
    return undefined;
  });
  revalidatePath(path);
  return state;
}
