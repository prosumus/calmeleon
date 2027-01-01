"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireSession } from "../../server/current-user.ts";
import { decideDuplicate, undoDecision } from "../../server/duplicates.ts";
import { type ActionState, runAction } from "../action.ts";
import { adminAreaPath } from "../areas.ts";

const Decision = z.object({ pairId: z.uuid(), verdict: z.enum(["same", "different"]) });
const Undo = z.object({ decisionId: z.uuid() });

const path = adminAreaPath("duplicates");

export async function decideAction(_: ActionState, form: FormData): Promise<ActionState> {
  const { database, access } = await requireSession(path);
  const state = await runAction(async () => {
    const input = Decision.parse(Object.fromEntries(form));
    await decideDuplicate(database, access, input, new Date());
    return undefined;
  });
  revalidatePath(path);
  return state;
}

export async function undoAction(_: ActionState, form: FormData): Promise<ActionState> {
  const { database, access } = await requireSession(path);
  const state = await runAction(async () => {
    const input = Undo.parse(Object.fromEntries(form));
    await undoDecision(database, access, input, new Date());
    return undefined;
  });
  revalidatePath(path);
  return state;
}
