import type { Database } from "@calmeleon/db";
import { type Context, Hono } from "hono";

import { parseFilterQuery } from "../calendar/event-query.ts";
import { InvalidQueryError, NotFoundError } from "../server/errors.ts";
import { readCalendarFeed, readFilteredFeed } from "../server/public-calendar.ts";

/** The ICS links below `/feeds`. */
export function createFeeds(requireDatabase: () => Database): Hono {
  const answer = (c: Context, feed: string) =>
    c.body(feed, 200, { "Content-Type": "text/calendar; charset=utf-8" });

  return new Hono()
    .get("/events.ics", async (c) => {
      const query = parseFilterQuery(new URL(c.req.url).searchParams);
      return answer(c, await readFilteredFeed(requireDatabase(), query));
    })
    .get("/:file", async (c) => {
      const slug = /^(.+)\.ics$/.exec(c.req.param("file"))?.[1];
      if (slug === undefined) throw new NotFoundError("Not an ICS link");
      // The filter of a published calendar is fixed. Ignoring another one would mislead.
      const problems = [...new URL(c.req.url).searchParams.keys()].map(
        (parameter) => ({ parameter, code: "unknown-parameter" }) as const,
      );
      if (problems.length > 0) throw new InvalidQueryError(problems);
      return answer(c, await readCalendarFeed(requireDatabase(), slug));
    });
}
