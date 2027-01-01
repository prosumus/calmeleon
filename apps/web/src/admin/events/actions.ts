"use server";

import { correctionField } from "@calmeleon/core";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireSession, type Session } from "../../server/current-user.ts";
import { confirmCorrection, correctEvent, undoCorrection } from "../../server/events.ts";
import { type ActionState, runAction } from "../action.ts";
import { adminAreaPath } from "../areas.ts";
import { readChanges } from "./event-input.ts";

const path = adminAreaPath("events");

const Target = z.object({ eventId: z.uuid() });
const CorrectionTarget = Target.extend({ field: correctionField });

async function change(
  form: FormData,
  work: (session: Session, entries: Record<string, unknown>) => Promise<void>,
): Promise<ActionState> {
  const session = await requireSession(path);
  const state = await runAction(async () => {
    await work(session, Object.fromEntries(form));
    return undefined;
  });
  revalidatePath(path, "layout");
  return state;
}

export async function correctEventAction(_: ActionState, form: FormData): Promise<ActionState> {
  return change(form, async ({ database, access }, entries) => {
    const { eventId } = Target.parse(entries);
    await correctEvent(database, access, { eventId, values: readChanges(entries) }, new Date());
  });
}

/** Hides an event from the public. Undoing this correction shows it again. */
export async function hideEventAction(_: ActionState, form: FormData): Promise<ActionState> {
  return change(form, async ({ database, access }, entries) => {
    const { eventId } = Target.parse(entries);
    const values = { visibility: "private" } as const;
    await correctEvent(database, access, { eventId, values }, new Date());
  });
}

export async function undoCorrectionAction(_: ActionState, form: FormData): Promise<ActionState> {
  return change(form, ({ database, access }, entries) =>
    undoCorrection(database, access, CorrectionTarget.parse(entries), new Date()),
  );
}

export async function confirmCorrectionAction(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  return change(form, ({ database, access }, entries) =>
    confirmCorrection(database, access, CorrectionTarget.parse(entries), new Date()),
  );
}
