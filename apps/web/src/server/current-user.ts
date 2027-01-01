import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { type Identity, identify } from "./identity.ts";
import { loginPath } from "./login-path.ts";
import { getRuntime, type Runtime } from "./runtime.ts";

export interface Session extends Identity {
  database: Runtime["database"];
  queue: Runtime["queue"];
  /** Origin under which people reach the website. */
  appUrl: string;
}

/** The user of this request, or `null` if nobody is logged in. */
export const findSession = cache(async (): Promise<Session | null> => {
  const requestHeaders = await headers();
  const runtime = getRuntime();
  const identity = runtime && (await identify(runtime, requestHeaders, new Date()));
  return (
    identity && {
      ...identity,
      database: runtime.database,
      queue: runtime.queue,
      appUrl: runtime.settings.appUrl,
    }
  );
});

/**
 * The user of this request with rights and database. Sends people who are not logged in to the
 * login, and from there to `path`. Call it in every page and every server action of the
 * administration: layouts are not rendered again when the page changes.
 */
export async function requireSession(path: string): Promise<Session> {
  return (await findSession()) ?? redirect(loginPath(path));
}
