import { signIn } from "./auth.ts";
import { LoginError } from "./errors.ts";
import type { Runtime } from "./runtime.ts";
import { isUsername } from "./username.ts";

/** Logs somebody in. Does not say whether the user name or the password was wrong. */
export async function logIn(
  { auth, limits }: Runtime,
  headers: Headers,
  credentials: { username: string; password: string },
): Promise<void> {
  const username = isUsername(credentials.username) ? credentials.username : null;
  const isRight = await limits.guard(headers, username, () =>
    username === null ? Promise.resolve(false) : signIn(auth, headers, credentials),
  );
  if (!isRight) throw new LoginError("wrongLogin");
}

/** Ends the session and returns to the public website. */
export async function endLogin(
  { auth, settings }: Pick<Runtime, "auth" | "settings">,
  headers: Headers,
): Promise<Response> {
  const response = await auth.api.signOut({ headers, asResponse: true });
  const answer = new Headers({ location: settings.appUrl });
  for (const cookie of response.headers.getSetCookie()) answer.append("set-cookie", cookie);
  return new Response(null, { status: 303, headers: answer });
}
