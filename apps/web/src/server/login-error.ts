import type messages from "../../messages/de.json";

type LoginErrorKey = keyof (typeof messages)["login"]["errors"];

const keys: Record<string, LoginErrorKey> = {
  unavailable: "unavailable",
  email_not_found: "email",
  account_not_linked: "account",
};

/** The message for the `error` that the login adds to its address, if there is one. */
export function loginErrorKey(error: unknown): LoginErrorKey | undefined {
  if (error === undefined) return undefined;
  const key = typeof error === "string" && Object.hasOwn(keys, error) ? keys[error] : undefined;
  return key ?? "failed";
}
