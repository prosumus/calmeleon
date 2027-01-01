import type { Position } from "@calmeleon/core";
import type { PublishedCalendar, Source, SyncRun } from "@calmeleon/db";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";

import {
  createCalendar,
  deleteCalendar,
  getCalendar,
  listEditableCalendars,
  updateCalendar,
} from "../server/calendars.ts";
import { NotFoundError } from "../server/errors.ts";
import { listPublicPlaces, listUnits } from "../server/public-calendar.ts";
import { createPlaces, deletePlace, updatePlace } from "../server/places.ts";
import type { Runtime } from "../server/runtime.ts";
import {
  acceptRemovals,
  createSource,
  deleteSource,
  getSource,
  listSourceRuns,
  listSources,
  requestSync,
  updateSource,
} from "../server/sources.ts";
import { createUnit, deleteUnit, updateUnit } from "../server/units.ts";
import { given, refuseInvalid } from "./body.ts";
import { type Caller, type CallerEnv, limitBody, requireCaller } from "./caller.ts";
import {
  CalendarChangesSchema,
  EditableCalendarListSchema,
  EditableCalendarSchema,
  NewCalendarSchema,
  NewPlaceSchema,
  NewSourceSchema,
  NewUnitSchema,
  PlaceChangesSchema,
  RunListSchema,
  SourceChangesSchema,
  SourceListSchema,
  SourceSchema,
  SyncRequestSchema,
  UnitChangesSchema,
} from "./editor-schemas.ts";
import { json, problem } from "./responses.ts";
import { PlaceSchema, UnitSchema } from "./schemas.ts";

const byId = z.object({ id: z.uuid() });
const body = <T extends z.ZodType>(schema: T) => ({
  required: true,
  content: { "application/json": { schema } },
});

/** What editors can do with sources, units and published calendars, within their rights. */
export function createEditorApi(requireRuntime: () => Runtime): OpenAPIHono<CallerEnv> {
  const api = new OpenAPIHono<CallerEnv>({ defaultHook: refuseInvalid });
  const caller = requireCaller(requireRuntime);
  const common = {
    security: [{ apiToken: [] as string[] }],
    middleware: [caller, limitBody],
  };
  const errors = {
    401: problem("There is no valid API token and no login"),
    503: problem("The server has no database, or the worker cannot be reached"),
  };
  const writeErrors = {
    400: problem("The body is not valid, see `errors`"),
    403: problem("You do not have the right to do this"),
    404: problem("It does not exist, or something the body names does not"),
    409: problem("It does not fit what is there, see `code`"),
    413: problem("The body is too large"),
    415: problem("The body is not sent as `application/json`"),
    ...errors,
  };
  const readErrors = { 404: problem("It does not exist, or you may not edit it"), ...errors };
  const done = (description: string) => ({ 204: { description }, ...writeErrors });

  // Sources

  api.openapi(
    createRoute({
      ...common,
      method: "get",
      path: "/sources",
      summary: "List the sources you may edit",
      responses: { 200: json(SourceListSchema, "The sources, by name"), ...errors },
    }),
    async (c) => {
      const { database, access } = c.get("caller");
      const items = (await listSources(database, access)).map(({ source, lastRun }) => ({
        ...toSource(source),
        lastRun: lastRun && toRun(lastRun),
      }));
      return c.json({ items }, 200);
    },
  );
  api.openapi(
    createRoute({
      ...common,
      method: "post",
      path: "/sources",
      summary: "Add a source",
      description: "The worker fetches it for the first time within a minute.",
      request: { body: body(NewSourceSchema) },
      responses: { 201: json(SourceSchema, "The new source"), ...writeErrors },
    }),
    async (c) => {
      const { database, access } = c.get("caller");
      return c.json(toSource(await createSource(database, access, c.req.valid("json"))), 201);
    },
  );
  api.openapi(
    createRoute({
      ...common,
      method: "get",
      path: "/sources/{id}",
      summary: "Get a source",
      request: { params: byId },
      responses: { 200: json(SourceSchema, "The source"), ...readErrors },
    }),
    async (c) => c.json(await readSource(c.get("caller"), c.req.valid("param").id), 200),
  );
  api.openapi(
    createRoute({
      ...common,
      method: "patch",
      path: "/sources/{id}",
      summary: "Change a source, or pause it",
      description: "Only the fields that are sent change. A new link is fetched at once.",
      request: { params: byId, body: body(SourceChangesSchema) },
      responses: { 200: json(SourceSchema, "The changed source"), ...writeErrors },
    }),
    async (c) => {
      const caller = c.get("caller");
      const { id } = c.req.valid("param");
      const changes = given(c.req.valid("json"));
      await updateSource(caller.database, caller.access, caller.queue, id, changes);
      return c.json(await readSource(caller, id), 200);
    },
  );
  api.openapi(
    createRoute({
      ...common,
      method: "delete",
      path: "/sources/{id}",
      summary: "Delete a source with its events",
      request: { params: byId },
      responses: done("The source is deleted"),
    }),
    async (c) => {
      const { database, access, queue } = c.get("caller");
      await deleteSource(database, access, queue, c.req.valid("param").id);
      return c.body(null, 204);
    },
  );
  api.openapi(
    createRoute({
      ...common,
      method: "post",
      path: "/sources/{id}/sync",
      summary: "Synchronise a source now, or confirm a held run",
      request: { params: byId, body: body(SyncRequestSchema) },
      responses: {
        202: { description: "The worker will do it; see the runs of the source" },
        ...writeErrors,
      },
    }),
    async (c) => {
      const { database, access, queue } = c.get("caller");
      const { id: sourceId } = c.req.valid("param");
      const { acceptedRemovals: removals } = c.req.valid("json");
      await (removals === undefined
        ? requestSync(database, access, queue, sourceId)
        : acceptRemovals(database, access, queue, { sourceId, removals }));
      return c.body(null, 202);
    },
  );
  api.openapi(
    createRoute({
      ...common,
      method: "get",
      path: "/sources/{id}/runs",
      summary: "List the latest 50 runs of a source",
      request: { params: byId },
      responses: { 200: json(RunListSchema, "The runs, newest first"), ...readErrors },
    }),
    async (c) => {
      const { database, access } = c.get("caller");
      const runs = await listSourceRuns(database, access, c.req.valid("param").id, 50);
      if (!runs) throw new NotFoundError("The source does not exist");
      return c.json({ items: runs.map(toRun) }, 200);
    },
  );

  // Units

  api.openapi(
    createRoute({
      ...common,
      method: "post",
      path: "/units",
      summary: "Add an organisation or a unit below one",
      request: { body: body(NewUnitSchema) },
      responses: { 201: json(UnitSchema, "The new unit"), ...writeErrors },
    }),
    async (c) => {
      const caller = c.get("caller");
      const { id } = await createUnit(
        caller.database,
        caller.access,
        withPosition(c.req.valid("json")),
      );
      return c.json(await readUnit(caller, id), 201);
    },
  );
  api.openapi(
    createRoute({
      ...common,
      method: "patch",
      path: "/units/{id}",
      summary: "Change or move a unit",
      description: "Only the fields that are sent change.",
      request: { params: byId, body: body(UnitChangesSchema) },
      responses: { 200: json(UnitSchema, "The changed unit"), ...writeErrors },
    }),
    async (c) => {
      const caller = c.get("caller");
      const { id } = c.req.valid("param");
      const changes = withPosition(given(c.req.valid("json")));
      await updateUnit(caller.database, caller.access, caller.queue, id, changes);
      return c.json(await readUnit(caller, id), 200);
    },
  );
  api.openapi(
    createRoute({
      ...common,
      method: "delete",
      path: "/units/{id}",
      summary: "Delete a unit that is empty",
      request: { params: byId },
      responses: done("The unit is deleted"),
    }),
    async (c) => {
      const { database, access, queue } = c.get("caller");
      await deleteUnit(database, access, queue, c.req.valid("param").id);
      return c.body(null, 204);
    },
  );

  // Places

  api.openapi(
    createRoute({
      ...common,
      method: "post",
      path: "/places",
      summary: "Add a place (admins)",
      request: { body: body(NewPlaceSchema) },
      responses: { 201: json(PlaceSchema, "The new place"), ...writeErrors },
    }),
    async (c) => {
      const caller = c.get("caller");
      const input = withPosition(c.req.valid("json"));
      const [place] = await createPlaces(caller.database, caller.access, caller.queue, [input]);
      return c.json(await readPlace(caller, place!.id), 201);
    },
  );
  api.openapi(
    createRoute({
      ...common,
      method: "patch",
      path: "/places/{id}",
      summary: "Change or move a place (admins)",
      description: "Only the fields that are sent change. What is inside of it moves as well.",
      request: { params: byId, body: body(PlaceChangesSchema) },
      responses: { 200: json(PlaceSchema, "The changed place"), ...writeErrors },
    }),
    async (c) => {
      const caller = c.get("caller");
      const { id } = c.req.valid("param");
      const changes = withPosition(given(c.req.valid("json")));
      await updatePlace(caller.database, caller.access, caller.queue, id, changes);
      return c.json(await readPlace(caller, id), 200);
    },
  );
  api.openapi(
    createRoute({
      ...common,
      method: "delete",
      path: "/places/{id}",
      summary: "Delete a place with nothing inside of it (admins)",
      request: { params: byId },
      responses: done("The place is deleted"),
    }),
    async (c) => {
      const { database, access, queue } = c.get("caller");
      await deletePlace(database, access, queue, c.req.valid("param").id);
      return c.body(null, 204);
    },
  );

  // Published calendars

  api.openapi(
    createRoute({
      ...common,
      method: "get",
      path: "/calendars/editable",
      summary: "List the calendars you may edit",
      description: "With their filters, and also those that are switched off.",
      responses: { 200: json(EditableCalendarListSchema, "The calendars, by name"), ...errors },
    }),
    async (c) => {
      const { database, access } = c.get("caller");
      const calendars = await listEditableCalendars(database, access);
      return c.json({ items: calendars.map(toCalendar) }, 200);
    },
  );
  api.openapi(
    createRoute({
      ...common,
      method: "post",
      path: "/calendars",
      summary: "Publish a calendar",
      request: { body: body(NewCalendarSchema) },
      responses: { 201: json(EditableCalendarSchema, "The new calendar"), ...writeErrors },
    }),
    async (c) => {
      const { database, access } = c.get("caller");
      return c.json(toCalendar(await createCalendar(database, access, c.req.valid("json"))), 201);
    },
  );
  api.openapi(
    createRoute({
      ...common,
      method: "get",
      path: "/calendars/{id}",
      summary: "Get a calendar with its filter",
      request: { params: byId },
      responses: { 200: json(EditableCalendarSchema, "The calendar"), ...readErrors },
    }),
    async (c) => {
      const { database, access } = c.get("caller");
      const calendar = await getCalendar(database, access, c.req.valid("param").id);
      if (!calendar) throw new NotFoundError("The calendar does not exist");
      return c.json(toCalendar(calendar), 200);
    },
  );
  api.openapi(
    createRoute({
      ...common,
      method: "patch",
      path: "/calendars/{id}",
      summary: "Change a calendar, or switch it off",
      description: "Only the fields that are sent change. The link stays.",
      request: { params: byId, body: body(CalendarChangesSchema) },
      responses: { 200: json(EditableCalendarSchema, "The changed calendar"), ...writeErrors },
    }),
    async (c) => {
      const { database, access } = c.get("caller");
      const changes = given(c.req.valid("json"));
      const calendar = await updateCalendar(database, access, c.req.valid("param").id, changes);
      return c.json(toCalendar(calendar), 200);
    },
  );
  api.openapi(
    createRoute({
      ...common,
      method: "delete",
      path: "/calendars/{id}",
      summary: "Delete a calendar and its link",
      request: { params: byId },
      responses: done("The calendar is deleted"),
    }),
    async (c) => {
      const { database, access } = c.get("caller");
      await deleteCalendar(database, access, c.req.valid("param").id);
      return c.body(null, 204);
    },
  );
  return api;
}

async function readSource({ database, access }: Caller, id: string) {
  const source = await getSource(database, access, id);
  if (!source) throw new NotFoundError("The source does not exist");
  return toSource(source);
}

async function readPlace({ database }: Caller, id: string) {
  const place = (await listPublicPlaces(database)).find((each) => each.id === id);
  if (!place) throw new NotFoundError("The place does not exist");
  return place;
}

/** The database has latitude and longitude next to the other fields. */
const withPosition = <T extends { coordinates?: Position | null | undefined }>({
  coordinates,
  ...fields
}: T) => ({
  ...fields,
  ...(coordinates !== undefined && (coordinates ?? { latitude: null, longitude: null })),
});

async function readUnit({ database }: Caller, id: string) {
  const unit = (await listUnits(database)).get(id);
  if (!unit) throw new NotFoundError("The unit does not exist");
  return unit;
}

// They name every field, so that a new column does not get out by accident.

const toSource = (source: Source): z.infer<typeof SourceSchema> => ({
  id: source.id,
  name: source.name,
  slug: source.slug,
  url: source.url,
  ownerUnitId: source.ownerUnitId,
  defaultUnitId: source.defaultUnitId,
  defaultPlaceId: source.defaultPlaceId,
  intervalMinutes: source.intervalMinutes,
  priority: source.priority,
  timeZone: source.timeZone,
  publishPermission: source.publishPermission,
  enabled: source.enabled,
});

const toRun = (run: SyncRun): z.infer<typeof RunListSchema>["items"][number] => ({
  id: run.id,
  startedAt: run.startedAt.toISOString(),
  finishedAt: run.finishedAt?.toISOString() ?? null,
  outcome: run.outcome,
  received: run.received,
  added: run.added,
  changed: run.changed,
  removed: run.removed,
  skipped: run.skipped,
  error: run.error,
});

const toCalendar = (calendar: PublishedCalendar): z.infer<typeof EditableCalendarSchema> => ({
  id: calendar.id,
  slug: calendar.slug,
  name: calendar.name,
  ownerUnitId: calendar.ownerUnitId,
  enabled: calendar.enabled,
  filter: calendar.filter,
});
