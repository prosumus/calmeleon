"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { passwordLink } from "../../login/password-link.ts";
import { requireSession, type Session } from "../../server/current-user.ts";
import { changeRole, grantRight, withdrawRight } from "../../server/rights.ts";
import {
  createUser,
  resetPassword,
  setUserLocked,
  type UserWithLink,
} from "../../server/user-accounts.ts";
import { isUsername } from "../../server/username.ts";
import { type ActionState, runAction } from "../action.ts";
import { adminAreaPath } from "../areas.ts";

const Right = z.object({ userId: z.uuid(), unitId: z.uuid() });
const Role = z.object({ userId: z.uuid(), role: z.enum(["user", "admin"]) });

const Lock = z.object({
  userId: z.uuid(),
  isLocked: z.enum(["true", "false"]).transform((value) => value === "true"),
});
const NewUser = z.object({
  username: z.string().trim().refine(isUsername),
  name: z.string().trim().min(1).max(100),
});

async function change<Input>(
  schema: z.ZodType<Input>,
  form: FormData,
  write: (database: Session["database"], access: Session["access"], input: Input) => Promise<void>,
): Promise<ActionState> {
  return run(async ({ database, access }) => {
    await write(database, access, schema.parse(Object.fromEntries(form)));
    return undefined;
  });
}

async function run<Result>(
  work: (session: Session) => Promise<Result>,
): Promise<ActionState<Result>> {
  const path = adminAreaPath("users");
  const session = await requireSession(path);
  const state = await runAction(() => work(session));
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

export async function setLockedAction(_: ActionState, form: FormData): Promise<ActionState> {
  return change(Lock, form, (database, access, input) =>
    setUserLocked(database, access, input, new Date()),
  );
}

/** Returns the link for the first password, which is shown only this once. */
export async function createUserAction(
  _: ActionState<string>,
  form: FormData,
): Promise<ActionState<string>> {
  return makeLink(({ database, access }) =>
    createUser(database, access, NewUser.parse(Object.fromEntries(form)), new Date()),
  );
}

/** Returns the link for a new password, which is shown only this once. */
export async function resetPasswordAction(
  _: ActionState<string>,
  form: FormData,
): Promise<ActionState<string>> {
  return makeLink(({ database, access }) =>
    resetPassword(database, access, z.uuid().parse(form.get("userId")), new Date()),
  );
}

const makeLink = (work: (session: Session) => Promise<UserWithLink>) =>
  run(async (session) => passwordLink(session.appUrl, await work(session)));
