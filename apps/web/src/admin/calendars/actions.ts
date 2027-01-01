"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import {
  type CalendarPreview,
  createCalendar,
  deleteCalendar,
  previewCalendar,
  setCalendarEnabled,
  updateCalendar,
} from "../../server/calendars.ts";
import { requireSession, type Session } from "../../server/current-user.ts";
import { type ActionState, runAction } from "../action.ts";
import { adminAreaPath } from "../areas.ts";
import { calendarInput, calendarSlugInput, parseFilter } from "./calendar-input.ts";

const path = adminAreaPath("calendars");

async function change<Result>(
  work: (session: Session) => Promise<Result>,
): Promise<ActionState<Result>> {
  const session = await requireSession(path);
  const state = await runAction(() => work(session));
  revalidatePath(path, "layout");
  return state;
}

/** Adds a calendar, or changes the one in `calendarId`, and shows it. */
export async function saveCalendarAction(
  _: ActionState<string>,
  form: FormData,
): Promise<ActionState<string>> {
  const state = await change(async ({ database, access }) => {
    const entries = Object.fromEntries(form);
    const calendarId = z.uuid().optional().parse(entries["calendarId"]);
    if (calendarId === undefined) {
      const settings = calendarInput.extend(calendarSlugInput.shape).parse(entries);
      const filter = parseFilter(form);
      return (await createCalendar(database, access, { ...settings, filter })).id;
    }
    const settings = { ...calendarInput.parse(entries), filter: parseFilter(form) };
    return (await updateCalendar(database, access, calendarId, settings)).id;
  });
  if (state.result !== undefined) redirect(`${path}/${state.result}`);
  return state;
}

/** Shows what matches the filter in the form. Nothing is saved. */
export async function previewCalendarAction(
  _: ActionState<CalendarPreview>,
  form: FormData,
): Promise<ActionState<CalendarPreview>> {
  const { database } = await requireSession(path);
  return runAction(() => previewCalendar(database, parseFilter(form), new Date()));
}

export async function setCalendarEnabledAction(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  return change(async ({ database, access }) => {
    const input = z
      .object({ calendarId: z.uuid(), enabled: z.stringbool() })
      .parse(Object.fromEntries(form));
    await setCalendarEnabled(database, access, input);
    return undefined;
  });
}

export async function deleteCalendarAction(_: ActionState, form: FormData): Promise<ActionState> {
  const state = await change(async ({ database, access }) => {
    await deleteCalendar(database, access, z.uuid().parse(form.get("id")));
    return undefined;
  });
  if (!state.error) redirect(path);
  return state;
}
