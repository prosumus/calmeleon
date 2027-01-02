import { describe, expect, test } from "vitest";

import type { PlaceKind } from "../places/place-tree.ts";
import {
  createPlacePlanner,
  type FeedSite,
  type LookedUpAddress,
  type PlannedPlace,
} from "./plan-place.ts";

const place = (
  id: string,
  kind: PlaceKind,
  parentId: string | null,
  name: string,
  address: string | null = null,
  isFromFeed = false,
): PlannedPlace => ({ id, kind, parentId, name, aliases: [], address, isFromFeed });

const places = [
  place("de", "country", null, "Germany"),
  place("town", "city", "de", "Oldtown"),
  place("hall", "building", "town", "Town hall", "Markt 1"),
  place("room", "room", "hall", "Blue room"),
  place("church", "building", "town", "Church", "Ring 2"),
  place("barn", "building", "town", "Barn", "Ring 9", true),
  place("yard-1", "building", "town", "Yard", "Ring 7"),
  place("yard-2", "building", "town", "Shed", "Ring 7"),
];
const site = (changes: Partial<FeedSite>): FeedSite => ({
  ...{ name: null, shortName: null, address: null, accuracy: null },
  ...{ latitude: null, longitude: null, isPlace: true },
  ...changes,
});
const position = { latitude: 50.5, longitude: 11.25 };
const answer: LookedUpAddress = {
  ...{ country: "DE", city: "Newtown", street: "Weg 4", position: { latitude: 51, longitude: 12 } },
  ...{ googlePlaceId: "g", mapUrl: "https://maps.example.org/g" },
};
const plan = (changes: Partial<FeedSite>, lookups: [string, LookedUpAddress | null][] = []) =>
  createPlacePlanner(places, new Map(lookups))(site(changes));
const open = (query: string | null = null) => ({ kind: "open", query });
const link = (placeId: string) => ({ kind: "link", placeId });

describe("a managed place", () => {
  test.each<[string, Partial<FeedSite>, string]>([
    ["with the same name", { name: "Town hall", address: "Markt 1, 12345 Oldtown" }, "hall"],
    ["in the text alone", { name: "Town hall, Markt 1, 12345 Oldtown" }, "hall"],
    ["without a postcode", { name: "Church", address: "Ring 2, Oldtown" }, "church"],
    [
      "by its short name",
      { name: "Kirche", shortName: "Church", address: "12345 Oldtown" },
      "church",
    ],
    ["inside of a building", { name: "Blue room, Town hall", address: "12345 Oldtown" }, "room"],
    ["that is the town", { name: "Oldtown", address: "12345 Oldtown" }, "town"],
    [
      "of an organiser",
      { name: "Choir", address: "Ring 2, 12345 Oldtown", isPlace: false },
      "church",
    ],
  ])("%s is linked", (_, changes, id) => {
    expect(plan(changes)).toEqual(link(id));
  });
});

describe("a new place", () => {
  test("gets what the feed says, below a town that exists", () => {
    const input = {
      ...{ name: "Library, Weg 4, 12345 Oldtown", shortName: "LIB" },
      ...{ address: "Weg 4, 12345 Oldtown", ...position },
    };
    expect(plan(input)).toEqual({
      kind: "create",
      country: { id: "de" },
      city: { id: "town" },
      building: {
        ...{ name: "Library", aliases: ["LIB"], address: "Weg 4", ...position },
        ...{ coordinatesFromGoogle: false, googlePlaceId: null, mapUrl: null },
      },
    });
  });

  test("brings its town and its country", () => {
    expect(plan({ name: "Library", address: "Weg 4, A-1010 Newtown" })).toMatchObject({
      country: { name: "Österreich" },
      city: { name: "Newtown" },
      building: { name: "Library" },
    });
    expect(plan({ name: "Newtown", address: "12345 Newtown, Deutschland" })).toMatchObject({
      country: { id: "de" },
      city: { name: "Newtown" },
      building: null,
    });
  });

  test("with the name of another one at another address is told apart", () => {
    expect(plan({ name: "Church", address: "Weg 4, 12345 Oldtown" })).toMatchObject({
      kind: "create",
      building: { name: "Church (Weg 4)" },
    });
  });

  test("can share the address of one that came from a feed", () => {
    expect(plan({ name: "Stable", address: "Ring 9, 12345 Oldtown" })).toMatchObject({
      kind: "create",
      building: { name: "Stable" },
    });
  });
});

describe("an address lookup", () => {
  const address = "Weg 4, 12345 Newtown";

  test("is asked for what the feed leaves open, and completes the place", () => {
    expect(plan({ name: "Library", address })).toEqual(open(address));
    expect(plan({ name: "Library", address }, [[address, answer]])).toEqual({
      kind: "create",
      country: { id: "de" },
      city: { name: "Newtown" },
      building: {
        ...{ name: "Library", aliases: [], address: "Weg 4", latitude: 51, longitude: 12 },
        ...{ coordinatesFromGoogle: true, googlePlaceId: "g", mapUrl: answer.mapUrl },
      },
    });
  });

  test("that finds nothing, or another town, leaves the place open", () => {
    expect(plan({ name: "Library", address }, [[address, null]])).toEqual(open());
    const elsewhere = { ...answer, city: "Farville" };
    expect(plan({ name: "Library", address }, [[address, elsewhere]])).toEqual(open());
  });

  test("uses the coordinates if there is no address; of a town, only the town", () => {
    const query = "50.500000,11.250000";
    expect(plan({ name: "Library", ...position })).toEqual(open(query));
    expect(plan({ name: "Library", ...position }, [[query, answer]])).toMatchObject({
      building: { address: "Weg 4", ...position, coordinatesFromGoogle: false },
    });
    expect(
      plan({ name: "Library", ...position, accuracy: "CITY" }, [[query, answer]]),
    ).toMatchObject({
      city: { name: "Newtown" },
      building: { address: null, latitude: null, longitude: null },
    });
  });
});

test.each<[string, Partial<FeedSite>]>([
  ["only a name", { name: "Library" }],
  ["a street that could be in any town", { name: "Library", address: "Weg 4" }],
  [
    "the address of a place that a person named",
    { name: "Museum", address: "Markt 1, 12345 Oldtown" },
  ],
  [
    "an organiser at an address with two places",
    { name: "Choir", address: "Ring 7, 12345 Oldtown", isPlace: false },
  ],
  ["an organiser without a name or a street", { address: "12345 Oldtown", isPlace: false }],
  ["nothing at all", {}],
])("%s stays open", (_, changes) => {
  expect(plan(changes)).toEqual(open());
});
