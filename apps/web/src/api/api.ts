import { type Occurrence, type PublicPlace, toPosition } from "@calmeleon/core";
import type { Database, PublicEvent } from "@calmeleon/db";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";

import { eventQuerySchema } from "../calendar/event-query.ts";
import {
  getEvent,
  listCalendars,
  listEvents,
  listPublicPlaces,
  listUnits,
  type PublicUnit,
} from "../server/public-calendar.ts";
import type { Runtime } from "../server/runtime.ts";
import { refuseInvalid } from "./body.ts";
import { createEditorApi } from "./editor-routes.ts";
import { answerProblem } from "./problem.ts";
import { json, problem } from "./responses.ts";
import {
  CalendarListSchema,
  EventDetailsSchema,
  EventListSchema,
  type EventSchema,
  PlaceListSchema,
  UnitListSchema,
} from "./schemas.ts";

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

const placesRoute = createRoute({
  method: "get",
  path: "/places",
  summary: "List all places",
  description:
    "Each with what is its own. What is inside of a building has the address of the building.",
  responses: { 200: json(PlaceListSchema, "The places, by name"), ...common },
});

const calendarsRoute = createRoute({
  method: "get",
  path: "/calendars",
  summary: "List the published calendars",
  responses: { 200: json(CalendarListSchema, "The calendars, by name"), ...common },
});

/** The REST API below `/api/v1`. */
export function createApi(requireDatabase: () => Database, requireRuntime: () => Runtime) {
  const api = new OpenAPIHono({ defaultHook: refuseInvalid });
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
    const items = Array.from(units.values());
    return c.json({ items }, 200);
  });
  api.openapi(placesRoute, async (c) =>
    c.json({ items: await listPublicPlaces(requireDatabase()) }, 200),
  );
  api.openapi(calendarsRoute, async (c) => {
    const calendars = await listCalendars(requireDatabase());
    const items = calendars.map(({ slug, name, unit }) => ({ slug, name, unit: toUnitName(unit) }));
    return c.json({ items }, 200);
  });
  api.route("/", createEditorApi(requireRuntime));
  api.openAPIRegistry.registerComponent("securitySchemes", "apiToken", {
    type: "http",
    scheme: "bearer",
    description: "An API token from the administration. It has the rights of its owner",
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

const toEventPlace = ({ id, label, address, mapUrl, ...position }: PublicPlace) => ({
  id,
  name: label,
  address,
  coordinates: toPosition(position),
  mapUrl,
});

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
    place: event.place && toEventPlace(event.place),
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
