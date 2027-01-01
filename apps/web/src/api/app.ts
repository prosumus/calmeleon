import type { Database } from "@calmeleon/db";
import { Hono } from "hono";
import { etag } from "hono/etag";

import { NotFoundError } from "../server/errors.ts";
import type { Runtime } from "../server/runtime.ts";
import { createApi } from "./api.ts";
import { createFeeds } from "./feeds.ts";
import { answerProblem, UnavailableError } from "./problem.ts";

/**
 * Everything that programs read, mounted in the routes of Next.js.
 *
 * @param getDatabase gives `null` if no database is set up
 * @param getRuntime gives `null` if no login is set up; then nobody can change anything
 */
export function createApp(
  getDatabase: () => Database | null,
  getRuntime: () => Runtime | null = () => null,
): Hono {
  const requireDatabase = () => {
    const database = getDatabase();
    if (!database) throw new UnavailableError("No database is set up");
    return database;
  };
  const requireRuntime = () => {
    const runtime = getRuntime();
    if (!runtime) throw new UnavailableError("No login is set up");
    return runtime;
  };

  const app = new Hono();
  app.onError(answerProblem);
  app.notFound((c) => answerProblem(new NotFoundError("Unknown address"), c));
  // Weak, because a server in between may compress the answer.
  app.use(etag({ weak: true }));
  app.use(async (c, next) => {
    await next();
    // May be kept, but not used without asking: an event can become private at any time.
    if (!c.res.headers.has("Cache-Control")) c.header("Cache-Control", "public, no-cache");
  });
  app.route("/api/v1", createApi(requireDatabase, requireRuntime));
  app.route("/feeds", createFeeds(requireDatabase));
  return app;
}
