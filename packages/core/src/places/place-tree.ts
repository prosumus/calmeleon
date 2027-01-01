/** What a place is, from the top to the bottom. */
export const placeKinds = ["country", "city", "area", "building", "floor", "room"] as const;
export type PlaceKind = (typeof placeKinds)[number];

/** What each kind can be directly below. `null` is the top. */
const parentKinds: Record<PlaceKind, readonly (PlaceKind | null)[]> = {
  country: [null],
  city: ["country"],
  building: ["city", "area"],
  floor: ["building"],
  room: ["building", "floor", "area"],
  // A campus or a square in a city, or a wing or a stage in a building.
  area: ["city", "area", "building", "floor"],
};

export const canBeBelow = (kind: PlaceKind, parent: PlaceKind | null): boolean =>
  parentKinds[kind].includes(parent);

/** The kinds that can be directly below a place, or at the top. */
export const kindsBelow = (parent: PlaceKind | null): PlaceKind[] =>
  placeKinds.filter((kind) => canBeBelow(kind, parent));

/** Whether a place of this kind has an address and coordinates of its own. */
export const hasAddress = (kind: PlaceKind): boolean => kind === "building" || kind === "area";

/**
 * IDs of the places that are precise enough to say that two events are at the same place. A town
 * is not, because most events of an installation are in the same few.
 */
export const venueIds = (places: Iterable<Pick<PlaceNode, "id" | "kind">>): Set<string> =>
  new Set(
    Array.from(places)
      .filter(({ kind }) => kind !== "country" && kind !== "city")
      .map(({ id }) => id),
  );

export interface PlaceNode {
  id: string;
  kind: PlaceKind;
  name: string;
  parentId: string | null;
}

/**
 * Each place with everything above it, the place itself first. Needs the whole tree, which must
 * have no cycles.
 */
export function placeChains<P extends PlaceNode>(places: Iterable<P>): Map<string, P[]> {
  const byId = new Map(Array.from(places, (place) => [place.id, place]));
  const chains = new Map<string, P[]>();
  const chainOf = (place: P): P[] => {
    const known = chains.get(place.id);
    if (known) return known;
    const parent = place.parentId === null ? undefined : byId.get(place.parentId);
    if (place.parentId !== null && !parent) {
      throw new Error(`The parent ${place.parentId} of a place is missing from the list`);
    }
    const chain = [place, ...(parent ? chainOf(parent) : [])];
    chains.set(place.id, chain);
    return chain;
  };
  for (const place of byId.values()) chainOf(place);
  return chains;
}
