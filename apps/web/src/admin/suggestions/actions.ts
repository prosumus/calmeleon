"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireSession } from "../../server/current-user.ts";
import { ifPossible } from "../../server/if-possible.ts";
import {
  decideSuggestion,
  setSuggestionLimits,
  suggestionKinds,
} from "../../server/suggestions.ts";
import { type ActionState, runAction } from "../action.ts";
import { adminAreaPath } from "../areas.ts";

const Decision = z.object({
  suggestionId: z.uuid(),
  verdict: z.enum(["accepted", "rejected"]),
});

const Limits = z
  .object({
    kind: z.enum(suggestionKinds),
    isEnabled: z.stringbool(),
    requiredDecisions: z.coerce.number().int().min(1).max(100_000),
    requiredPercent: z.coerce.number().int().min(0).max(100),
  })
  .transform(({ requiredPercent, ...limits }) => ({
    ...limits,
    requiredPrecision: requiredPercent / 100,
  }));

const path = adminAreaPath("suggestions");

export async function decideSuggestionAction(_: ActionState, form: FormData): Promise<ActionState> {
  const { database, access } = await requireSession(path);
  const state = await runAction(async () => {
    const input = Decision.parse(Object.fromEntries(form));
    await decideSuggestion(database, access, input, new Date());
    return undefined;
  });
  revalidatePath(path);
  return state;
}

export async function setLimitsAction(_: ActionState, form: FormData): Promise<ActionState> {
  const { database, access, queue } = await requireSession(path);
  const state = await runAction(async () => {
    await setSuggestionLimits(database, access, Limits.parse(Object.fromEntries(form)));
    await ifPossible(queue.requestSuggestions());
    return undefined;
  });
  revalidatePath(path);
  return state;
}
