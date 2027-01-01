import { type Address, nearestPosition, NO_ADDRESS } from "./address.ts";
import { locationKey } from "./find-place.ts";
import { type PlaceKind, type PlaceNode, placeChains } from "./place-tree.ts";

export interface StoredPlace extends PlaceNode, Address {
  aliases: readonly string[];
}

/** A place as everybody sees it. A room has the address, coordinates and link of its building. */
export interface PublicPlace extends Address {
  id: string;
  kind: PlaceKind;
  /** Its names up to the town: "Blue room, Town hall, Oldtown". */
  label: string;
  /** The same with the address: "Blue room, Town hall, Market 1, Oldtown". */
  fullLabel: string;
}

interface Described {
  place: PublicPlace;
  /** All words that its names and its address consist of. */
  words: ReadonlySet<string>;
}

export interface PlaceDirectory {
  get: (id: string | null) => PublicPlace | null;
  /**
   * Where an event is, in one line: the place, and the text of the source if it says more.
   * `null` if nobody knows.
   */
  describe: (text: string | null, id: string | null, withAddress?: boolean) => string | null;
}

/** Prepares places for the public. Needs the whole tree. */
export function createPlaceDirectory(places: readonly StoredPlace[]): PlaceDirectory {
  const byId = new Map(places.map((place) => [place.id, place]));
  const chains = placeChains(places);
  const known = new Map<string, Described>();

  const find = (id: string | null): Described | null => {
    const chain = id === null ? undefined : chains.get(id);
    if (!chain || id === null) return null;
    let described = known.get(id);
    if (!described) {
      described = describePlace(chain, nearestPosition(id, byId));
      known.set(id, described);
    }
    return described;
  };

  return {
    get: (id) => find(id)?.place ?? null,
    describe(text, id, withAddress = false) {
      const found = find(id);
      if (!found) return text;
      const { place, words } = found;
      const label = withAddress ? place.fullLabel : place.label;
      const saysMore =
        text !== null &&
        locationKey(text)
          .split(" ")
          .some((word) => word !== "" && !words.has(word));
      if (!saysMore) return label;
      // A town alone says less than any text.
      return place.kind === "city" || place.kind === "country" ? text : `${label} (${text})`;
    },
  };
}

function describePlace(
  chain: readonly StoredPlace[],
  position: Pick<Address, "latitude" | "longitude"> | null,
): Described {
  const [place] = chain as [StoredPlace, ...StoredPlace[]];
  const address = chain.find((each) => each.address !== null)?.address ?? null;
  const inside = chain.filter(({ kind }) => kind !== "city" && kind !== "country");
  const town = chain.filter(({ kind }) => kind === "city");
  const nameOf = (parts: (StoredPlace | string | null)[]) =>
    parts
      .flatMap((part) => (part === null ? [] : typeof part === "string" ? [part] : [part.name]))
      .join(", ");
  const isCountry = place.kind === "country";
  const fullLabel = isCountry ? place.name : nameOf([...inside, address, ...town]);
  const { latitude, longitude } = position ?? NO_ADDRESS;
  const mapUrl = chain.find((each) => each.mapUrl !== null)?.mapUrl ?? null;
  return {
    place: {
      id: place.id,
      kind: place.kind,
      label: isCountry ? place.name : nameOf([...inside, ...town]),
      fullLabel,
      address,
      latitude,
      longitude,
      mapUrl: mapUrl ?? toMapUrl(position, address === null ? null : fullLabel),
    },
    words: new Set(
      chain
        .flatMap(({ name, aliases, address }) => [name, ...aliases, address ?? ""])
        .flatMap((text) => locationKey(text).split(" ")),
    ),
  };
}

/** A search in Google Maps, which needs no key. `null` if it could show another place. */
function toMapUrl(
  position: Pick<Address, "latitude" | "longitude"> | null,
  text: string | null,
): string | null {
  const query = position ? `${position.latitude},${position.longitude}` : text;
  if (query === null) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
