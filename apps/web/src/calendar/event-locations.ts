import { nearestPosition } from "@calmeleon/core";
import type { OrgUnit } from "@calmeleon/db";

import type { CalendarEntry } from "./load-calendar.ts";

/** An event with the first of its dates. */
export interface LocatedEvent extends CalendarEntry {
  /** How many further dates it has. */
  more: number;
}

/** Somewhere on the map, with everything that takes place there. */
export interface EventLocation {
  id: string;
  /** What the address belongs to. That of an organisation stands in for an unknown venue. */
  kind: "organisation";
  name: string;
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
 * Says where events are on the map: at the address of their organisation, or else of the nearest
 * one above it that has coordinates. Takes dates by start, and has each event once.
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
    const { unitId } = located.event;
    const unit = unitId === null ? null : nearestPosition(unitId, byId);
    if (!unit) {
      missing.push(located);
      continue;
    }
    const { id, name, address, latitude, longitude } = unit;
    const location = locations.get(id) ?? {
      ...{ id, kind: "organisation", name, address, latitude, longitude },
      events: [],
    };
    location.events.push(located);
    locations.set(id, location);
  }
  return { locations: [...locations.values()], missing };
}
