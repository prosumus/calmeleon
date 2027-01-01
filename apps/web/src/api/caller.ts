import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";

import { ForeignOriginError, UnauthorizedError } from "../server/errors.ts";
import { type Identity, identify } from "../server/identity.ts";
import type { Runtime } from "../server/runtime.ts";

/** Who sends a request, and what it can be answered with. */
export type Caller = Identity & Pick<Runtime, "database" | "queue">;

export interface CallerEnv {
  Variables: { caller: Caller };
}

/** Lets only people through who are logged in or send an API token. It runs before all checks. */
export const requireCaller = (requireRuntime: () => Runtime) =>
  createMiddleware<CallerEnv>(async (c, next) => {
    const runtime = requireRuntime();
    const { headers, method } = c.req.raw;
    const identity = await identify(runtime, headers, new Date());
    if (!identity) throw new UnauthorizedError("Nobody is logged in");
    // Browsers add the login by themselves, also for another website. A token is added on purpose.
    const hasToken = /^Bearer\b/i.test(headers.get("authorization") ?? "");
    const isForeign = headers.get("origin") !== new URL(runtime.settings.appUrl).origin;
    if (method !== "GET" && !hasToken && isForeign) {
      throw new ForeignOriginError("The request does not come from this website");
    }
    c.set("caller", { ...identity, database: runtime.database, queue: runtime.queue });
    await next();
    // Only for this person, and rights can change at any time.
    c.header("Cache-Control", "private, no-store");
  });

const MAX_BODY_BYTES = 200_000;

export const limitBody = bodyLimit({
  maxSize: MAX_BODY_BYTES,
  onError: () => {
    throw new HTTPException(413);
  },
});
