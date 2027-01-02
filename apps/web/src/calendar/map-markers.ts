// The browser uses this, so it must not import `@calmeleon/core`.

/** What the map needs to know of a location. */
export interface MapLocation {
  id: string;
  kind: "place" | "position" | "organisation";
  latitude: number;
  longitude: number;
  /** Number of events there. */
  count: number;
}

/** One circle on the map. Locations with the same position share it. */
export interface MapMarker {
  /** The position as text. */
  id: string;
  longitude: number;
  latitude: number;
  locationIds: string[];
  count: number;
  /** Events whose venue is known, not only the address of their organisation. */
  venues: number;
}

export function toMarkers(locations: readonly MapLocation[]): MapMarker[] {
  const markers = new Map<string, MapMarker>();
  for (const { id: locationId, kind, latitude, longitude, count } of locations) {
    const id = `${latitude},${longitude}`;
    const marker = markers.get(id) ?? {
      ...{ id, longitude, latitude, count: 0, venues: 0 },
      locationIds: [],
    };
    marker.locationIds.push(locationId);
    marker.count += count;
    if (kind !== "organisation") marker.venues += count;
    markers.set(id, marker);
  }
  return [...markers.values()];
}

/** The corners of a box around all markers: southwest and northeast, longitude first. */
export function boundsOf(
  markers: readonly MapMarker[],
): [west: number, south: number, east: number, north: number] {
  const longitudes = markers.map(({ longitude }) => longitude);
  const latitudes = markers.map(({ latitude }) => latitude);
  return [
    Math.min(...longitudes),
    Math.min(...latitudes),
    Math.max(...longitudes),
    Math.max(...latitudes),
  ];
}
