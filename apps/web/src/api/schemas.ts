import { placeKinds } from "@calmeleon/core";
import { z } from "@hono/zod-openapi";

const UnitNameSchema = z
  .object({ path: z.string().openapi({ example: "example-org/music" }), name: z.string() })
  .openapi("UnitName");

export const CoordinatesSchema = z
  .object({ latitude: z.number(), longitude: z.number() })
  .openapi("Coordinates");

const addressFields = {
  address: z.string().nullable(),
  coordinates: CoordinatesSchema.nullable(),
  mapUrl: z.string().nullable().openapi({ description: "Link to a map" }),
};

const EventPlaceSchema = z
  .object({
    id: z.uuid(),
    name: z.string().openapi({
      description: "With the names of the places around it",
      example: "Blue room, Town hall, Oldtown",
    }),
    ...addressFields,
  })
  .openapi("EventPlace", { description: "A room has the address of its building" });

const dateOrTime = (description: string) =>
  z.union([z.iso.datetime(), z.iso.date()]).openapi({ description });

const DatesSchema = z.object({
  start: dateOrTime("A moment in UTC, or a day if `allDay` is set"),
  end: dateOrTime("In the same form as `start`; for whole days the day after the last one"),
});

export const EventSchema = z
  .object({
    id: z.uuid().openapi({
      description: "Stays the same for as long as the event exists. All dates of a series share it",
    }),
    seriesId: z.uuid().nullable().openapi({
      description: "For a changed date of a series, the `id` of the series",
    }),
    title: z.string().nullable(),
    description: z.string().nullable().openapi({ description: "Plain text, not HTML" }),
    location: z.string().nullable().openapi({ description: "What the source calls the place" }),
    place: EventPlaceSchema.nullable().openapi({
      description: "The managed place, if it is known for certain",
    }),
    url: z.url().nullable(),
    organizer: z.string().nullable(),
    categories: z.array(z.string()),
    unit: UnitNameSchema.nullable(),
    status: z.enum(["confirmed", "tentative", "cancelled"]),
    allDay: z.boolean(),
    ...DatesSchema.shape,
    timeZone: z.string().openapi({ example: "Europe/Berlin" }),
    recurring: z.boolean().openapi({ description: "Whether the event is part of a series" }),
  })
  .openapi("Event");

export const EventListSchema = z
  .object({
    items: z.array(EventSchema),
    nextCursor: z.string().nullable().openapi({ description: "`null` at the end of the list" }),
  })
  .openapi("EventList");

export const EventDetailsSchema = EventSchema.extend({
  sources: z.array(z.string()).openapi({ description: "Names of the calendars it came from" }),
  occurrences: z.array(DatesSchema).openapi({
    description:
      "When it takes place, from three months ago to 18 months ahead. Changed dates of a series are events of their own",
  }),
}).openapi("EventDetails");

export const UnitSchema = UnitNameSchema.extend({
  id: z.uuid().openapi({ description: "Stays the same when the unit is renamed or moved" }),
  parent: z.string().nullable().openapi({ description: "`path` of the unit above" }),
  address: z.string().nullable().openapi({
    description: "Units without an address have that of the unit above",
  }),
  coordinates: CoordinatesSchema.nullable(),
  mapUrl: z.string().nullable().openapi({ description: "Link to a map" }),
}).openapi("Unit");

export const PlaceSchema = z
  .object({
    id: z.uuid(),
    kind: z.enum(placeKinds),
    name: z.string(),
    aliases: z.array(z.string()).openapi({ description: "Other names and spellings" }),
    parentId: z.uuid().nullable().openapi({ description: "`id` of the place around it" }),
    ...addressFields,
  })
  .openapi("Place");

export const PlaceListSchema = z.object({ items: z.array(PlaceSchema) }).openapi("PlaceList");

export const UnitListSchema = z
  .object({
    items: z.array(UnitSchema),
  })
  .openapi("UnitList");

export const CalendarListSchema = z
  .object({
    items: z.array(
      z
        .object({
          slug: z.string(),
          name: z.string(),
          unit: UnitNameSchema.openapi({ description: "Who is responsible for the calendar" }),
        })
        .openapi("Calendar"),
    ),
  })
  .openapi("CalendarList");
