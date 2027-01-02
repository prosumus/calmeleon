import { toPosition, type Position } from "../places/address.ts";
import { createPlaceFinder, type KnownPlace, locationKey } from "../places/find-place.ts";
import { placeChains } from "../places/place-tree.ts";
import { countryCode, countryName, readPostalAddress } from "../places/postal-address.ts";

/** Where something from a feed is, as far as the feed says it. */
export interface FeedSite {
  name: string | null;
  shortName: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  /** `CITY` if the position is only the centre of the town. */
  accuracy: string | null;
  /**
   * Whether it is a place itself. An organiser is at a place, so any place with its address will
   * do, whatever the name.
   */
  isPlace: boolean;
}

/** What an address lookup found. `null` in the plan's input if it found nothing certain. */
export interface LookedUpAddress {
  /** As in ISO 3166. */
  country: string;
  city: string;
  street: string | null;
  /** `null` if it may not be kept. */
  position: Position | null;
  googlePlaceId: string;
  mapUrl: string;
}

/** A managed place with what decides whether a place from a feed is the same. */
export interface PlannedPlace extends KnownPlace {
  /** Whether it was made from a feed, and not by a person. */
  isFromFeed: boolean;
}

export type Existing = { id: string } | { name: string };

export interface NewBuilding {
  name: string;
  aliases: string[];
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  /** Whether the coordinates come from the lookup. */
  coordinatesFromGoogle: boolean;
  googlePlaceId: string | null;
  mapUrl: string | null;
}

export type PlacePlan =
  | { kind: "link"; placeId: string }
  /** `building` is `null` if the place is the town itself. */
  | { kind: "create"; country: Existing; city: Existing; building: NewBuilding | null }
  /** Waits for a person, or for the answer to `query`. */
  | { kind: "open"; query: string | null };

const MAX_NAME = 200;
const MAX_QUERY = 300;
/** Shorter ones, such as "A", are found in too many texts. */
const MIN_ALIAS = 3;

/** The text by which the answer of a lookup for coordinates is stored. */
const positionQuery = ({ latitude, longitude }: Position) =>
  `${latitude.toFixed(6)},${longitude.toFixed(6)}`;

/**
 * Prepares the decision which managed place something from a feed is. Needs the whole tree. Never
 * guesses: without a certain town and country, or if a place of a person could be meant, it
 * stays open.
 *
 * @param lookups the answers so far, by query
 */
export function createPlacePlanner(
  places: readonly PlannedPlace[],
  lookups: ReadonlyMap<string, LookedUpAddress | null>,
): (site: FeedSite) => PlacePlan {
  const chains = placeChains(places);
  const find = createPlaceFinder(places, []);
  const keysOf = ({ name, aliases }: KnownPlace) => [name, ...aliases].map(locationKey);
  const countries = places.filter(({ kind }) => kind === "country");
  const cities = places.filter(({ kind }) => kind === "city");
  const codeOf = (country: KnownPlace) =>
    [country.name, ...country.aliases].map(countryCode).find((code) => code !== null) ?? null;
  const countryOf = (place: KnownPlace) => chains.get(place.id)!.at(-1)!;

  /** The town, if there is no doubt which one is meant. */
  function locate(city: string, code: string | null): Pick<Town, "country" | "city"> | null {
    const key = locationKey(city);
    if (key === "") return null;
    const known = cities.filter(
      (each) => keysOf(each).includes(key) && (code === null || codeOf(countryOf(each)) === code),
    );
    if (known.length === 1) return { country: countryOf(known[0]!), city: known[0]! };
    if (known.length > 1 || code === null || city.length > MAX_NAME) return null;
    const country = countries.find((each) => codeOf(each) === code);
    const name = countryName(code);
    if (!country && name === null) return null;
    return { country: country ?? { name: name! }, city: { name: city } };
  }

  function findTown(site: FeedSite): { town: Town } | { query: string | null } {
    const text = site.address ?? site.name ?? "";
    const address = readPostalAddress(text);
    const position = toPosition(site);
    const isExact = site.accuracy !== "CITY";
    const own = { street: address.street, position: isExact ? position : null, found: null };
    if (address.city !== null) {
      const town = locate(address.city, address.country);
      if (town) return { town: { ...town, ...own } };
    } else {
      // Without a postcode only a town that somebody knows is a town.
      const towns = address.parts.flatMap((part) => {
        const isKnown = cities.some((each) => keysOf(each).includes(locationKey(part)));
        return isKnown ? [locate(part, address.country)] : [];
      });
      if (towns.length === 1 && towns[0]) return { town: { ...towns[0], ...own } };
    }

    // A street alone is in many towns.
    const isComplete = address.city !== null || (site.address !== null && address.parts.length > 1);
    const query = isComplete
      ? text.replace(/\s+/gu, " ").trim()
      : position && positionQuery(position);
    if (query === null || query.length > MAX_QUERY) return { query: null };
    const found = lookups.get(query);
    if (found === undefined) return { query };
    if (!found) return { query: null };
    // The lookup always finds something. It has to be in the town that the feed names.
    const words = new Set(locationKey(text).split(" "));
    const isNamed = locationKey(found.city)
      .split(" ")
      .every((word) => words.has(word));
    const town = isComplete && !isNamed ? null : locate(found.city, found.country);
    if (!town) return { query: null };
    if (!isComplete && !isExact) return { town: { ...town, ...own } };
    return { town: { ...town, ...own, street: address.street ?? found.street, found } };
  }

  return (site) => {
    const located = findTown(site);
    if (!("town" in located)) return { kind: "open", query: located.query };
    const { town } = located;
    const { country, city, street, position, found } = town;
    const cityId = "id" in city ? city.id : null;
    const within = places.filter(
      (place) => place.kind !== "city" && chains.get(place.id)!.some(({ id }) => id === cityId),
    );
    const streetKey = locationKey(street ?? "");
    const addressOf = (place: KnownPlace) =>
      locationKey(chains.get(place.id)!.find(({ address }) => address !== null)?.address ?? "");
    const create = (building: NewBuilding | null): PlacePlan => ({
      kind: "create",
      country: "id" in country ? { id: country.id } : country,
      city: cityId === null ? city : { id: cityId },
      building,
    });

    const label = labelOf(site, town);
    if (label === null && street === null) {
      if (!site.isPlace) return { kind: "open", query: null };
      return cityId === null ? create(null) : { kind: "link", placeId: cityId };
    }
    const name = (label ?? street)!;
    if (name.length > MAX_NAME) return { kind: "open", query: null };

    const sameStreet =
      streetKey === ""
        ? []
        : within.filter(({ address }) => address !== null && locationKey(address) === streetKey);
    if (!site.isPlace && sameStreet.length === 1) {
      return { kind: "link", placeId: sameStreet[0]!.id };
    }
    if (cityId !== null) {
      for (const text of [name, site.shortName]) {
        const match = find(text, cityId).placeId;
        const place = text === null ? undefined : within.find(({ id }) => id === match);
        if (!place) continue;
        const known = addressOf(place);
        if (streetKey === "" || known === "" || known === streetKey) {
          return { kind: "link", placeId: place.id };
        }
      }
    }
    // A person gave this address to a place with another name, which may be the same one.
    if (site.isPlace ? sameStreet.some(({ isFromFeed }) => !isFromFeed) : sameStreet.length > 1) {
      return { kind: "open", query: null };
    }

    const isTaken = (wanted: string) =>
      within.some((place) => place.parentId === cityId && place.name === wanted);
    const unique = [name, `${name} (${street ?? site.shortName ?? ""})`].find(
      (each) => !isTaken(each),
    );
    if (unique === undefined) return { kind: "open", query: null };
    const { shortName } = site;
    const hasAlias =
      shortName !== null &&
      shortName.length >= MIN_ALIAS &&
      shortName.length <= MAX_NAME &&
      locationKey(shortName) !== locationKey(name);
    const fromLookup = position ? null : (found?.position ?? null);
    const coordinates = position ?? fromLookup;
    return create({
      name: unique,
      aliases: hasAlias ? [shortName] : [],
      address: street,
      latitude: coordinates?.latitude ?? null,
      longitude: coordinates?.longitude ?? null,
      coordinatesFromGoogle: fromLookup !== null,
      googlePlaceId: fromLookup ? found!.googlePlaceId : null,
      mapUrl: fromLookup ? found!.mapUrl : null,
    });
  };
}

interface Town {
  country: KnownPlace | { name: string };
  city: KnownPlace | { name: string };
  street: string | null;
  position: Position | null;
  found: LookedUpAddress | null;
}

/** The name without the address behind it, or `null` if there is nothing else. */
function labelOf({ name, shortName }: FeedSite, { street, city }: Town): string | null {
  const words = new Set([street ?? "", city.name].flatMap((text) => locationKey(text).split(" ")));
  for (const text of [name, shortName]) {
    const { parts } = readPostalAddress(text ?? "");
    const kept = parts.filter((part) =>
      locationKey(part)
        .split(" ")
        .some((word) => word !== "" && !words.has(word) && !/^\d{4,5}$/.test(word)),
    );
    if (kept.length > 0) return kept.join(", ");
  }
  return null;
}
