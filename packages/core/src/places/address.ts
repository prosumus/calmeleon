/** Where a place or an organisation is, as far as somebody said so. */
export interface Address {
  address: string | null;
  /** Coordinates come in pairs. */
  latitude: number | null;
  longitude: number | null;
  /** Link to a map. */
  mapUrl: string | null;
}

/** What came from a lookup at Google. */
export interface AddressOrigin {
  coordinatesFromGoogle: boolean;
  googlePlaceId: string | null;
}

export const NO_ADDRESS: Address = {
  address: null,
  latitude: null,
  longitude: null,
  mapUrl: null,
};

export interface Position {
  latitude: number;
  longitude: number;
}

/** The coordinates as a pair, or `null`. */
export const toPosition = ({
  latitude,
  longitude,
}: Pick<Address, "latitude" | "longitude">): Position | null =>
  latitude === null || longitude === null ? null : { latitude, longitude };

interface Located extends Pick<Address, "latitude" | "longitude"> {
  id: string;
  parentId: string | null;
}

/**
 * The place or the unit itself, or the nearest one above it that has coordinates: a room is where
 * its building is. Cities and countries have none, so a place never gets those of a city.
 */
export function nearestPosition<T extends Located>(
  id: string | null,
  byId: ReadonlyMap<string, T>,
): (T & Position) | null {
  const seen = new Set<string>();
  let node = id === null ? undefined : byId.get(id);
  while (node && !seen.has(node.id)) {
    const position = toPosition(node);
    if (position) return { ...node, ...position };
    seen.add(node.id);
    node = node.parentId === null ? undefined : byId.get(node.parentId);
  }
  return null;
}
