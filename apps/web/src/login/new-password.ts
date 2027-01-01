import { LoginError } from "../server/errors.ts";

export const MIN_LENGTH = 12;
export const MAX_LENGTH = 128;

/** A text field of a form, or "" if it is missing. */
export function textOf(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

/** Reads a new password that was entered twice. */
export function readNewPassword(form: FormData): string {
  const password = textOf(form, "password");
  if (password.length < MIN_LENGTH || password.length > MAX_LENGTH) throw new LoginError("length");
  if (password !== textOf(form, "repeat")) throw new LoginError("mismatch");
  return password;
}
