import type { Occurrence } from "@calmeleon/core";
import type { Database, PublicEvent } from "@calmeleon/db";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";

import { eventQuerySchema, toProblems } from "../calendar/event-query.ts";
import { InvalidQueryError, NotFoundError } from "../server/errors.ts";
import {
  getEvent,
  listCalendars,
  listEvents,
  listUnits,
  type PublicUnit,
} from "../server/public-calendar.ts";
import { answerProblem, ProblemSchema } from "./problem.ts";
import {
  CalendarListSchema,
  EventDetailsSchema,
  EventListSchema,
  type EventSchema,
  UnitListSchema,
} from "./schemas.ts";

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { "application/json": { schema } },
});
const problem = (description: string) => ({
  description,
  content: { "application/problem+json": { schema: ProblemSchema } },
});
const common = { 503: problem("The server has no database") };

const eventsRoute = createRoute({
  method: "get",
  path: "/events",
  summary: "List events by date",
  description:
    "One entry for each date on which an event takes place, by start, from three months ago to 18 months ahead. Repeat a filter parameter to allow several values; different ones have to apply together.",
  request: { query: eventQuerySchema },
  responses: {
    200: json(EventListSchema, "The events"),
    400: problem("A parameter is unknown or has a wrong value"),
    ...common,
  },
});

const eventRoute = createRoute({
  method: "get",
  path: "/events/{id}",
  summary: "Get an event",
  description: "`start` and `end` are those of the event itself, for a series its first date.",
  request: { params: z.object({ id: z.uuid() }) },
  responses: {
    200: json(EventDetailsSchema, "The event"),
    404: problem("There is no such event, or it is not public"),
    ...common,
  },
});

const unitsRoute = createRoute({
  method: "get",
  path: "/units",
  summary: "List all organisations and their units",
  responses: { 200: json(UnitListSchema, "The units, by path"), ...common },
});

const calendarsRoute = createRoute({
  method: "get",
  path: "/calendars",
  summary: "List the published calendars",
  responses: { 200: json(CalendarListSchema, "The calendars, by name"), ...common },
});

/** The REST API below `/api/v1`. */
export function createApi(requireDatabase: () => Database) {
  const api = new OpenAPIHono({
    defaultHook: (result) => {
      if (result.success) return;
      // No event has an ID that is not a UUID.
      if (result.target === "param") throw new NotFoundError("The event does not exist");
      throw new InvalidQueryError(toProblems(result.error));
    },
  });
  api.onError(answerProblem);

  api.openapi(eventsRoute, async (c) => {
    const { items, nextCursor } = await listEvents(requireDatabase(), c.req.valid("query"));
    return c.json(
      {
        items: items.map(({ event, occurrence, unit }) => toEvent(event, unit, occurrence)),
        nextCursor,
      },
      200,
    );
  });
  api.openapi(eventRoute, async (c) => {
    const details = await getEvent(requireDatabase(), c.req.valid("param").id);
    const { event, unit, sources, occurrences } = details;
    return c.json({ ...toEvent(event, unit), sources, occurrences: occurrences.map(toDates) }, 200);
  });
  api.openapi(unitsRoute, async (c) => {
    const units = await listUnits(requireDatabase());
    const items = Array.from(units.values(), ({ path, name, parent }) => ({ path, name, parent }));
    return c.json({ items }, 200);
  });
  api.openapi(calendarsRoute, async (c) => {
    const calendars = await listCalendars(requireDatabase());
    const items = calendars.map(({ slug, name, unit }) => ({ slug, name, unit: toUnitName(unit) }));
    return c.json({ items }, 200);
  });
  api.get("/openapi.json", (c) =>
    c.json(
      api.getOpenAPI31Document({
        openapi: "3.1.0",
        info: {
          title: "calmeleon",
          version: "1",
          description: "Events from many calendars, cleaned up and without duplicates.",
        },
        servers: [{ url: "/api/v1" }],
      }),
    ),
  );
  return api;
}

const toUnitName = ({ path, name }: PublicUnit) => ({ path, name });

const toDates = ({ startsAt, endsAt, startsOn, endsOn }: Occurrence) => ({
  start: startsOn ?? startsAt,
  end: endsOn ?? endsAt,
});

/** @param occurrence the date to show; without one, the event's own */
function toEvent(
  { time, recurrence, ...event }: PublicEvent,
  unit: PublicUnit | null,
  occurrence?: Occurrence,
): z.infer<typeof EventSchema> {
  const own = time.allDay
    ? { start: time.startsOn, end: time.endsOn }
    : { start: time.startsAt, end: time.endsAt };
  return {
    id: event.id,
    seriesId: event.seriesId,
    title: event.title,
    description: event.description,
    location: event.location,
    url: event.url,
    organizer: event.organizerName,
    categories: [...event.categories],
    unit: unit && toUnitName(unit),
    status: event.status,
    allDay: time.allDay,
    ...(occurrence ? toDates(occurrence) : own),
    timeZone: event.timeZone,
    recurring: recurrence !== null || event.seriesId !== null,
  };
}
