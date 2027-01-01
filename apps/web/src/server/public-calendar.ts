import {
  type EventFilter,
  type FeedEvent,
  type FeedSeries,
  type PlaceKind,
  type Position,
  toPosition,
  unitPaths,
  writeFeed,
} from "@calmeleon/core";
import type {
  Database,
  PublicEvent,
  PublicEventDetails,
  PublicOccurrence,
  PublicSeries,
} from "@calmeleon/db";
import { z } from "zod";

import {
  decodeCursor,
  encodeCursor,
  type EventQuery,
  type FilterQuery,
  toEventFilter,
} from "../calendar/event-query.ts";
import { InvalidQueryError, NotFoundError } from "./errors.ts";

// What everybody may see, so nothing here asks for rights. All events come from
// `database.publicEvents`, which leaves out the hidden ones.

/** A unit as the public sees it. */
export interface PublicUnit {
  id: string;
  /** The slugs from the root: `example-org/music`. */
  path: string;
  name: string;
  /** Path of the unit above, or `null`. */
  parent: string | null;
  /** Its own one; units without an address have that of the unit above. */
  address: string | null;
  coordinates: Position | null;
  mapUrl: string | null;
}

export interface PublicCalendar {
  slug: string;
  name: string;
  unit: PublicUnit;
}

/** An entry with the unit of its event. */
export type WithUnit<T extends { event: PublicEvent }> = T & { unit: PublicUnit | null };

/** All units by their ID, in the order of their paths. */
export async function listUnits(database: Database): Promise<Map<string, PublicUnit>> {
  const units = await database.orgUnits.list();
  const paths = new Map(Array.from(unitPaths(units), ([path, id]) => [id, path]));
  return new Map(
    units
      .map(({ id, name, parentId, ...unit }) => ({
        id,
        path: paths.get(id)!,
        name,
        parent: parentId === null ? null : paths.get(parentId)!,
        address: unit.address,
        coordinates: toPosition(unit),
        mapUrl: unit.mapUrl,
      }))
      .toSorted((a, b) => (a.path < b.path ? -1 : 1))
      .map((unit) => [unit.id, unit]),
  );
}

/** A place as the API lists it: what is its own, and not what it has from its building. */
export interface ListedPlace {
  id: string;
  kind: PlaceKind;
  name: string;
  aliases: string[];
  /** ID of the place around it. */
  parentId: string | null;
  address: string | null;
  coordinates: Position | null;
  mapUrl: string | null;
}

/** All places, by name. */
export const listPublicPlaces = async (database: Database): Promise<ListedPlace[]> =>
  (await database.places.list()).map(({ id, kind, name, aliases, parentId, ...place }) => ({
    id,
    kind,
    name,
    aliases: [...aliases],
    parentId,
    address: place.address,
    coordinates: toPosition(place),
    mapUrl: place.mapUrl,
  }));

/** The published calendars that are switched on, by name. */
export async function listCalendars(database: Database): Promise<PublicCalendar[]> {
  const [units, calendars] = [await listUnits(database), await database.publishedCalendars.list()];
  return calendars.flatMap(({ slug, name, ownerUnitId, enabled }) => {
    const unit = units.get(ownerUnitId);
    return enabled && unit ? [{ slug, name, unit }] : [];
  });
}

/**
 * The dates that match, by start.
 *
 * @throws InvalidQueryError if the query names something that does not exist
 */
export async function listEvents(
  database: Database,
  { from, to, calendar, limit, cursor, ...filter }: EventQuery,
): Promise<{ items: WithUnit<PublicOccurrence>[]; nextCursor: string | null }> {
  if (from && to && from >= to) {
    throw new InvalidQueryError([{ parameter: "to", code: "invalid-value" }]);
  }
  const { items, next } = await database.publicEvents.listOccurrences({
    filters: await resolveFilters(database, filter, calendar),
    from,
    to,
    limit,
    after: cursor === undefined ? undefined : decodeCursor(cursor),
  });
  const units = await listUnits(database);
  return {
    items: items.map((item) => ({ ...item, unit: unitOf(item.event, units) })),
    nextCursor: next && encodeCursor(next),
  };
}

/** @throws NotFoundError if the event does not exist or may not be seen */
export async function getEvent(
  database: Database,
  id: string,
): Promise<WithUnit<PublicEventDetails>> {
  // No event has an ID that is not a UUID, and the database would refuse the question.
  const details = z.uuid().safeParse(id).success ? await database.publicEvents.get(id) : null;
  if (!details) throw new NotFoundError("The event does not exist");
  return { ...details, unit: unitOf(details.event, await listUnits(database)) };
}

/** Name of the calendar behind a link that a visitor has made. */
const VISITOR_FEED_NAME = "calmeleon";

/**
 * The ICS file of a published calendar.
 *
 * @throws NotFoundError if there is no such calendar or it is switched off
 */
export async function readCalendarFeed(database: Database, slug: string): Promise<string> {
  const calendar = await database.publishedCalendars.getEnabled(slug);
  if (!calendar) throw new NotFoundError("The calendar does not exist");
  return createFeed(database, calendar.name, calendar.filter);
}

/**
 * The ICS file for the filter of a visitor.
 *
 * @throws InvalidQueryError if the query names something that does not exist
 */
export async function readFilteredFeed(database: Database, query: FilterQuery): Promise<string> {
  const filter = await resolveQuery(database, query);
  return createFeed(database, VISITOR_FEED_NAME, filter);
}

async function createFeed(database: Database, name: string, filter: EventFilter) {
  const units = await listUnits(database);
  const series = await database.publicEvents.listSeries([filter]);
  return writeFeed(
    name,
    series.map((entry) => toFeedSeries(entry, units)),
  );
}

function toFeedSeries(
  { event, changes, hidden }: PublicSeries,
  units: ReadonlyMap<string, PublicUnit>,
): FeedSeries {
  const toFeedEvent = ({
    id,
    seriesId,
    updatedAt,
    place,
    fullWhere,
    ...content
  }: PublicEvent): FeedEvent => ({
    ...content,
    uid: seriesId ?? id,
    location: fullWhere,
    position: place && toPosition(place),
    mapUrl: place?.mapUrl ?? null,
    unit: unitOf(content, units)?.path ?? null,
    changedAt: updatedAt.toISOString(),
  });
  return { event: event && toFeedEvent(event), changes: changes.map(toFeedEvent), hidden };
}

const unitOf = ({ unitId }: Pick<PublicEvent, "unitId">, units: ReadonlyMap<string, PublicUnit>) =>
  (unitId === null ? undefined : units.get(unitId)) ?? null;

const resolveQuery = async (database: Database, query: FilterQuery): Promise<EventFilter> =>
  toEventFilter(query, await database.orgUnits.list(), await database.places.list());

async function resolveFilters(
  database: Database,
  query: FilterQuery,
  calendar: string | undefined,
): Promise<EventFilter[]> {
  const filter = await resolveQuery(database, query);
  if (calendar === undefined) return [filter];
  const published = await database.publishedCalendars.getEnabled(calendar);
  if (!published) throw new InvalidQueryError([{ parameter: "calendar", code: "unknown-value" }]);
  return [filter, published.filter];
}
