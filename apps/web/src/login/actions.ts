"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { requireSession } from "../server/current-user.ts";
import { LoginError, type LoginErrorKey } from "../server/errors.ts";
import { logIn } from "../server/login.ts";
import { pathAfterLogin } from "../server/login-path.ts";
import { changeOwnPassword, setPasswordByLink } from "../server/passwords.ts";
import { getRuntime, type Runtime } from "../server/runtime.ts";
import { setUpAdmin } from "../server/setup.ts";
import { readNewPassword, textOf } from "./new-password.ts";

/** What a form about the login shows after it was sent. */
export interface LoginState {
  error?: LoginErrorKey;
  isDone?: boolean;
  /** What was entered, to keep it in the form. */
  username?: string;
}

/** Runs one step of the login and turns what people can do something about into a message. */
async function attempt(
  work: (runtime: Runtime, headers: Headers) => Promise<void>,
): Promise<LoginState> {
  const runtime = getRuntime();
  if (!runtime) return { error: "failed" };
  try {
    await work(runtime, await headers());
    return { isDone: true };
  } catch (error) {
    if (error instanceof LoginError) return { error: error.key };
    throw error;
  }
}

export async function logInAction(_: LoginState, form: FormData): Promise<LoginState> {
  const username = textOf(form, "username").trim();
  const state = await attempt((runtime, requestHeaders) =>
    logIn(runtime, requestHeaders, { username, password: textOf(form, "password") }),
  );
  if (state.isDone) redirect(pathAfterLogin(form.get("next")));
  return { ...state, username };
}

export async function setUpAction(_: LoginState, form: FormData): Promise<LoginState> {
  const state = await attempt((runtime, requestHeaders) =>
    setUpAdmin(runtime, requestHeaders, {
      code: textOf(form, "code").trim(),
      password: readNewPassword(form),
    }),
  );
  if (state.isDone) redirect(pathAfterLogin(form.get("next")));
  return state;
}

export async function setPasswordAction(_: LoginState, form: FormData): Promise<LoginState> {
  const state = await attempt((runtime, requestHeaders) =>
    setPasswordByLink(
      runtime,
      requestHeaders,
      { secret: textOf(form, "secret"), password: readNewPassword(form) },
      new Date(),
    ),
  );
  if (state.isDone) redirect(pathAfterLogin(undefined));
  return state;
}

export async function changePasswordAction(_: LoginState, form: FormData): Promise<LoginState> {
  const { access } = await requireSession("/admin/password");
  return attempt((runtime, requestHeaders) =>
    changeOwnPassword(runtime, access, requestHeaders, {
      current: textOf(form, "current"),
      password: readNewPassword(form),
    }),
  );
}
