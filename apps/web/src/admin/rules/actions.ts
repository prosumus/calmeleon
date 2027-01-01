"use server";

import type { RuleSetProblem } from "@calmeleon/core";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireSession } from "../../server/current-user.ts";
import { activateRuleSet, saveRuleSet } from "../../server/rule-sets.ts";
import { type ActionState, runAction } from "../action.ts";
import { adminAreaPath } from "../areas.ts";

const path = adminAreaPath("rules");

/** Saves the document as a new version and opens its preview, or returns what is wrong with it. */
export async function saveAction(
  _: ActionState<RuleSetProblem[]>,
  document: unknown,
): Promise<ActionState<RuleSetProblem[]>> {
  const { database, access } = await requireSession(path);
  const { result, error } = await runAction(() => saveRuleSet(database, access, document));
  if (!result) return error ? { error } : {};
  if (result.status === "invalid") return { result: result.problems };
  revalidatePath(path);
  redirect(`${path}/${result.ruleSet.id}`);
}

const Activation = z.object({ ruleSetId: z.uuid() });

/** Puts a version into use. Returns why that is not possible, or an empty list. */
export async function activateAction(
  _: ActionState<RuleSetProblem[]>,
  form: FormData,
): Promise<ActionState<RuleSetProblem[]>> {
  const { database, access } = await requireSession(path);
  const state = await runAction(async () => {
    const { ruleSetId } = Activation.parse(Object.fromEntries(form));
    const result = await activateRuleSet(database, access, ruleSetId, new Date());
    return result.status === "invalid" ? result.problems : [];
  });
  revalidatePath(path, "layout");
  return state;
}
