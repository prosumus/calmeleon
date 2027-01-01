"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireSession, type Session } from "../../server/current-user.ts";
import { changeRole, grantRight, withdrawRight } from "../../server/rights.ts";
import { type ActionState, runAction } from "../action.ts";
import { adminAreaPath } from "../areas.ts";

const Right = z.object({ userId: z.uuid(), unitId: z.uuid() });
const Role = z.object({ userId: z.uuid(), role: z.enum(["user", "admin"]) });

async function change<Input>(
  schema: z.ZodType<Input>,
  form: FormData,
  write: (database: Session["database"], access: Session["access"], input: Input) => Promise<void>,
): Promise<ActionState> {
  const path = adminAreaPath("users");
  const { database, access } = await requireSession(path);
  const state = await runAction(async () => {
    await write(database, access, schema.parse(Object.fromEntries(form)));
    return undefined;
  });
  revalidatePath(path, "layout");
  return state;
}

export async function grantRightAction(_: ActionState, form: FormData): Promise<ActionState> {
  return change(Right, form, grantRight);
}

export async function withdrawRightAction(_: ActionState, form: FormData): Promise<ActionState> {
  return change(Right, form, withdrawRight);
}

export async function changeRoleAction(_: ActionState, form: FormData): Promise<ActionState> {
  return change(Role, form, changeRole);
}
