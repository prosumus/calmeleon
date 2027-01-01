import { eventFilterSchema, ianaName, placeKinds } from "@calmeleon/core";
import { normaliseFeedUrl } from "@calmeleon/db";
import { z } from "@hono/zod-openapi";

import { mapUrl } from "../admin/address/address-input.ts";
import { MAX_ADDRESS } from "../admin/address/address-options.ts";
import { names } from "../admin/names.ts";
import { MAX_ALIASES, MAX_PLACE_TEXT } from "../admin/places/place-options.ts";
import { converted } from "../admin/sources/source-input.ts";
import {
  MAX_PERMISSION_LENGTH,
  MAX_PRIORITY,
  MAX_URL_LENGTH,
} from "../admin/sources/source-options.ts";

// What editors send and get. Units and sources are named by their `id`, which never changes.

const unitId = (description: string) => z.uuid().meta({ description });
const slug = names.slug.meta({
  description: "Short name: lower-case letters, digits and single hyphens",
  example: "music-school",
});

// Sources

const sourceFields = {
  name: names.name,
  slug,
  url: converted(normaliseFeedUrl, MAX_URL_LENGTH).meta({
    description: "ICS link, with `https`, `http` or `webcal`",
  }),
  ownerUnitId: unitId(
    "Unit that is responsible for the source. `null`: none, which only admins may choose",
  ).nullable(),
  defaultUnitId: unitId("Unit of events that no rule assigns").nullable(),
  defaultPlaceId: z.uuid().nullable().meta({
    description: "Place of events that name none",
  }),
  intervalMinutes: z.int().min(5).max(10_080),
  priority: z.int().min(-MAX_PRIORITY).max(MAX_PRIORITY).meta({
    description: "In a merged event, the source with the higher number wins",
  }),
  timeZone: converted(ianaName, 100).meta({
    description: "For times without a zone",
    example: "Europe/Berlin",
  }),
  publishPermission: z.string().trim().min(1).max(MAX_PERMISSION_LENGTH).nullable().meta({
    description: "Who allowed to publish the events, and where it is recorded. `null`: nobody",
  }),
};

export const NewSourceSchema = z
  .strictObject({
    ...sourceFields,
    ownerUnitId: sourceFields.ownerUnitId.default(null),
    defaultUnitId: sourceFields.defaultUnitId.default(null),
    defaultPlaceId: sourceFields.defaultPlaceId.default(null),
    intervalMinutes: sourceFields.intervalMinutes.default(60),
    priority: sourceFields.priority.default(0),
    timeZone: sourceFields.timeZone.default("Europe/Berlin"),
    publishPermission: sourceFields.publishPermission.default(null),
  })
  .openapi("NewSource");

export const SourceChangesSchema = z
  .strictObject({
    ...sourceFields,
    enabled: z.boolean().meta({ description: "`false` pauses the source; its events stay" }),
  })
  .partial()
  .openapi("SourceChanges");

const RunSchema = z
  .object({
    id: z.uuid(),
    startedAt: z.iso.datetime(),
    finishedAt: z.iso.datetime().nullable(),
    outcome: z.enum(["running", "succeeded", "unchanged", "held", "failed"]).openapi({
      description:
        "`held`: more than half of the coming events were missing, so nothing was taken over",
    }),
    received: z.int(),
    added: z.int(),
    changed: z.int(),
    removed: z.int(),
    skipped: z.int().openapi({ description: "Faulty events that were left out" }),
    error: z.string().nullable().openapi({ description: "Begins with a stable code" }),
  })
  .openapi("Run");

export const SourceSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    slug: z.string(),
    url: z.string(),
    ownerUnitId: z.uuid().nullable(),
    defaultUnitId: z.uuid().nullable(),
    defaultPlaceId: z.uuid().nullable(),
    intervalMinutes: z.int(),
    priority: z.int(),
    timeZone: z.string(),
    publishPermission: z.string().nullable(),
    enabled: z.boolean(),
  })
  .openapi("Source");

export const SourceListSchema = z
  .object({ items: z.array(SourceSchema.extend({ lastRun: RunSchema.nullable() })) })
  .openapi("SourceList");

export const RunListSchema = z.object({ items: z.array(RunSchema) }).openapi("RunList");

export const SyncRequestSchema = z
  .strictObject({
    acceptedRemovals: z.int().positive().optional().meta({
      description:
        "Confirms a held run: as many events as its `removed` says may vanish. If more are missing by now, the next run is held again",
    }),
  })
  .openapi("SyncRequest");

// Units

const addressFields = {
  address: z.string().trim().min(1).max(MAX_ADDRESS).nullable(),
  coordinates: z
    .strictObject({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
    })
    .nullable(),
  mapUrl: mapUrl.nullable().meta({ description: "Link to a map" }),
};
const noAddress = {
  address: addressFields.address.default(null),
  coordinates: addressFields.coordinates.default(null),
  mapUrl: addressFields.mapUrl.default(null),
};

const unitFields = {
  name: names.name,
  slug,
  parentId: unitId("Unit above").nullable(),
  ...addressFields,
  address: addressFields.address.meta({
    description: "Units without an address have that of the unit above",
  }),
};
export const NewUnitSchema = z
  .strictObject({ ...unitFields, parentId: unitFields.parentId.default(null), ...noAddress })
  .openapi("NewUnit");
export const UnitChangesSchema = z
  .strictObject({
    ...unitFields,
    parentId: unitFields.parentId.meta({
      description: "Moves the unit with everything below it; `null` puts it at the top",
    }),
  })
  .partial()
  .openapi("UnitChanges");

// Places

const placeText = z.string().trim().min(1).max(MAX_PLACE_TEXT);
const placeFields = {
  kind: z.enum(placeKinds),
  name: placeText,
  parentId: z.uuid().nullable().meta({ description: "Place around it; `null` for a country" }),
  aliases: z.array(placeText).max(MAX_ALIASES).meta({
    description: "Other names and spellings by which the place is recognised in events",
  }),
  ...addressFields,
};
export const NewPlaceSchema = z
  .strictObject({ ...placeFields, aliases: placeFields.aliases.default([]), ...noAddress })
  .openapi("NewPlace");
export const PlaceChangesSchema = z.strictObject(placeFields).partial().openapi("PlaceChanges");

// Published calendars

const filter = eventFilterSchema.meta({
  description:
    "Several values of one field mean “or”, different fields “and”; a hyphen excludes. Without fields, all published events match. `unit`, `source` and `place` take IDs",
});

const calendarFields = {
  name: names.name,
  ownerUnitId: unitId("Unit that is responsible for the calendar"),
  filter,
};
export const NewCalendarSchema = z
  .strictObject({
    ...calendarFields,
    slug: slug.meta({ description: "Part of the link `/feeds/{slug}.ics`; it stays forever" }),
  })
  .openapi("NewCalendar");
export const CalendarChangesSchema = z
  .strictObject({
    ...calendarFields,
    enabled: z.boolean().meta({ description: "`false` switches the link off" }),
  })
  .partial()
  .openapi("CalendarChanges");

export const EditableCalendarSchema = z
  .object({
    id: z.uuid(),
    slug: z.string(),
    name: z.string(),
    ownerUnitId: z.uuid(),
    enabled: z.boolean(),
    filter,
  })
  .openapi("EditableCalendar");
export const EditableCalendarListSchema = z
  .object({ items: z.array(EditableCalendarSchema) })
  .openapi("EditableCalendarList");
