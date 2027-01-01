"use server";

import type { FeedTestResult } from "@calmeleon/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireSession, type Session } from "../../server/current-user.ts";
import {
  acceptRemovals,
  createSource,
  deleteSource,
  requestSync,
  setSourceEnabled,
  testSource,
  updateSource,
} from "../../server/sources.ts";
import { type ActionState, runAction } from "../action.ts";
import { adminAreaPath } from "../areas.ts";
import { sourceInput, sourceTestInput } from "./source-input.ts";

const path = adminAreaPath("sources");

async function change<Result>(
  form: FormData,
  work: (session: Session, entries: Record<string, unknown>) => Promise<Result>,
): Promise<ActionState<Result>> {
  const session = await requireSession(path);
  const state = await runAction(() => work(session, Object.fromEntries(form)));
  revalidatePath(path, "layout");
  return state;
}

/** Adds a source, or changes the one in `sourceId`, and shows it. */
export async function saveSourceAction(
  _: ActionState<string>,
  form: FormData,
): Promise<ActionState<string>> {
  const state = await change(form, async ({ database, access, queue }, entries) => {
    const sourceId = z.uuid().optional().parse(entries["sourceId"]);
    const settings = sourceInput.parse(entries);
    if (sourceId === undefined) return (await createSource(database, access, settings)).id;
    await updateSource(database, access, queue, sourceId, settings);
    return sourceId;
  });
  if (state.result !== undefined) redirect(`${path}/${state.result}`);
  return state;
}

/** Tries out the link in the form. Nothing is saved. */
export async function testSourceAction(
  _: ActionState<FeedTestResult>,
  form: FormData,
): Promise<ActionState<FeedTestResult>> {
  const { access, queue } = await requireSession(path);
  return runAction(() =>
    testSource(access, queue, sourceTestInput.parse(Object.fromEntries(form))),
  );
}

export async function setSourceEnabledAction(_: ActionState, form: FormData): Promise<ActionState> {
  return change(form, async ({ database, access }, entries) => {
    const input = z.object({ sourceId: z.uuid(), enabled: z.stringbool() }).parse(entries);
    await setSourceEnabled(database, access, input);
    return undefined;
  });
}

const RunRequest = z.object({ sourceId: z.uuid(), lastRunId: z.string() });

/** Returns the `lastRunId` of the form, so that the page knows when a newer run is there. */
export async function requestSyncAction(
  _: ActionState<string>,
  form: FormData,
): Promise<ActionState<string>> {
  return change(form, async ({ database, access, queue }, entries) => {
    const { sourceId, lastRunId } = RunRequest.parse(entries);
    await requestSync(database, access, queue, sourceId);
    return lastRunId;
  });
}

export async function acceptRemovalsAction(
  _: ActionState<string>,
  form: FormData,
): Promise<ActionState<string>> {
  return change(form, async ({ database, access, queue }, entries) => {
    const { lastRunId, ...input } = RunRequest.extend({
      removals: z.coerce.number().int().positive(),
    }).parse(entries);
    await acceptRemovals(database, access, queue, input);
    return lastRunId;
  });
}

export async function deleteSourceAction(_: ActionState, form: FormData): Promise<ActionState> {
  const state = await change(form, async ({ database, access, queue }, { id }) => {
    await deleteSource(database, access, queue, z.uuid().parse(id));
    return undefined;
  });
  if (!state.error) redirect(path);
  return state;
}
