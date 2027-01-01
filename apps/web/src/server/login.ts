import { PROVIDER_ID } from "./auth.ts";
import { pathAfterLogin } from "./login-path.ts";
import type { Runtime } from "./runtime.ts";

/** Redirects after a form, with the cookies that Better Auth sets. */
function redirectWithCookies(location: string, from: Response): Response {
  const headers = new Headers({ location });
  for (const cookie of from.headers.getSetCookie()) headers.append("set-cookie", cookie);
  return new Response(null, { status: 303, headers });
}

/** Sends a person to the identity provider, and from there to `next`. */
export async function startLogin(
  { auth, settings }: Pick<Runtime, "auth" | "settings">,
  headers: Headers,
  next: unknown,
): Promise<Response> {
  const response = await auth.api.signInSocial({
    body: {
      provider: PROVIDER_ID,
      callbackURL: settings.appUrl + pathAfterLogin(next),
      errorCallbackURL: `${settings.appUrl}/login`,
      disableRedirect: true,
    },
    headers,
    asResponse: true,
  });
  // Without a provider there is no address, for example while it cannot be reached.
  const url = response.ok ? ((await response.json()) as { url?: string }).url : undefined;
  return redirectWithCookies(url ?? `${settings.appUrl}/login?error=unavailable`, response);
}

/** Ends the session here. The one at the identity provider belongs to other programs too. */
export async function endLogin(
  { auth, settings }: Pick<Runtime, "auth" | "settings">,
  headers: Headers,
): Promise<Response> {
  const response = await auth.api.signOut({ headers, asResponse: true });
  return redirectWithCookies(settings.appUrl, response);
}
