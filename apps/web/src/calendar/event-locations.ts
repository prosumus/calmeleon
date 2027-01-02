import { nearestPosition, toPosition } from "@calmeleon/core";
import type { OrgUnit, PublicEvent } from "@calmeleon/db";

import type { CalendarEntry } from "./load-calendar.ts";

/** An event with the first of its dates. */
export interface LocatedEvent extends CalendarEntry {
  /** How many further dates it has. */
  more: number;
}

/** Somewhere on the map, with everything that takes place there. */
export interface EventLocation {
  id: string;
  /**
   * What the position belongs to: a managed place, only the event itself, or its organisation,
   * which stands in for an unknown venue.
   */
  kind: "place" | "position" | "organisation";
  /** `null` if a source gives only coordinates. */
  name: string | null;
  address: string | null;
  latitude: number;
  longitude: number;
  events: LocatedEvent[];
}

export interface EventLocations {
  /** In the order of their first dates. */
  locations: EventLocation[];
  /** Events without any position, which the map cannot show. */
  missing: LocatedEvent[];
}

/**
 * Says where events are on the map: at their place, or else at the coordinates from their source, or
 * else at the address of their organisation or of the nearest one above it that has coordinates. Takes dates by start, and has each event once.
 */
export function locateEvents(
  dates: readonly CalendarEntry[],
  units: Iterable<OrgUnit>,
): EventLocations {
  const byId = new Map(Array.from(units, (unit) => [unit.id, unit]));
  const locations = new Map<string, EventLocation>();
  const missing: LocatedEvent[] = [];
  for (const [first, ...others] of Map.groupBy(dates, ({ event }) => event.id).values()) {
    const located = { ...first!, more: others.length };
    const found = findLocation(located.event, byId);
    if (!found) {
      missing.push(located);
      continue;
    }
    const location = locations.get(found.id) ?? { ...found, events: [] };
    location.events.push(located);
    locations.set(found.id, location);
  }
  return { locations: [...locations.values()], missing };
}

function findLocation(
  { id: eventId, place, where, position: own, unitId }: PublicEvent,
  units: ReadonlyMap<string, OrgUnit>,
): Omit<EventLocation, "events"> | null {
  const position = place && toPosition(place);
  if (position) {
    const { id, label, address } = place;
    return { id, kind: "place", name: label, address, ...position };
  }
  // Each such event is a location of its own. Markers join those with the same position.
  if (own) {
    return { id: `event-${eventId}`, kind: "position", name: where, address: null, ...own };
  }
  const unit = nearestPosition(unitId, units);
  if (!unit) return null;
  const { id, name, address, latitude, longitude } = unit;
  return { id, kind: "organisation", name, address, latitude, longitude };
}
