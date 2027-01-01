import { type EventFilter, unitPaths } from "@calmeleon/core";
import type { Database, PublicEvent, PublicEventDetails, PublicOccurrence } from "@calmeleon/db";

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
      .map(({ id, name, parentId }) => ({
        id,
        path: paths.get(id)!,
        name,
        parent: parentId === null ? null : paths.get(parentId)!,
      }))
      .toSorted((a, b) => (a.path < b.path ? -1 : 1))
      .map((unit) => [unit.id, unit]),
  );
}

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
  const details = await database.publicEvents.get(id);
  if (!details) throw new NotFoundError("The event does not exist");
  return { ...details, unit: unitOf(details.event, await listUnits(database)) };
}

const unitOf = ({ unitId }: PublicEvent, units: ReadonlyMap<string, PublicUnit>) =>
  (unitId === null ? undefined : units.get(unitId)) ?? null;

async function resolveFilters(
  database: Database,
  query: FilterQuery,
  calendar: string | undefined,
): Promise<EventFilter[]> {
  const filter = toEventFilter(query, await database.orgUnits.list());
  if (calendar === undefined) return [filter];
  const published = await database.publishedCalendars.getEnabled(calendar);
  if (!published) throw new InvalidQueryError([{ parameter: "calendar", code: "unknown-value" }]);
  return [filter, published.filter];
}
