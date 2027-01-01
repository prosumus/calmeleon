import { expect, test } from "vitest";

import { NO_ADDRESS } from "./address.ts";
import type { PlaceKind } from "./place-tree.ts";
import { createPlaceDirectory, type StoredPlace } from "./public-place.ts";

const place = (
  id: string,
  kind: PlaceKind,
  name: string,
  parentId: string | null,
  changes: Partial<StoredPlace> = {},
): StoredPlace => ({ id, kind, name, parentId, aliases: [], ...NO_ADDRESS, ...changes });

const mapUrl = "https://maps.example.org/school";
const { get, describe } = createPlaceDirectory([
  place("land", "country", "Land", null),
  place("town", "city", "Oldtown", "land"),
  place("hall", "building", "Town hall", "town", {
    address: "Market 1",
    latitude: 50.5,
    longitude: 11,
    aliases: ["TH"],
  }),
  place("floor", "floor", "First floor", "hall"),
  place("room", "room", "Blue room", "floor"),
  place("school", "building", "School", "town", { address: "Lane 2", mapUrl }),
  place("barn", "building", "Barn", "town", { address: "Field 3 & 4" }),
  place("shed", "building", "Shed", "town"),
]);

test("a room has the address, the coordinates and the map of its building", () => {
  expect(get("room")).toEqual({
    id: "room",
    kind: "room",
    label: "Blue room, First floor, Town hall, Oldtown",
    fullLabel: "Blue room, First floor, Town hall, Market 1, Oldtown",
    address: "Market 1",
    latitude: 50.5,
    longitude: 11,
    mapUrl: "https://www.google.com/maps/search/?api=1&query=50.5%2C11",
  });
});

test.each([
  ["school", mapUrl],
  [
    "barn",
    "https://www.google.com/maps/search/?api=1&query=Barn%2C%20Field%203%20%26%204%2C%20Oldtown",
  ],
  ["shed", null],
  ["town", null],
])("the map of %s is %s", (id, expected) => {
  expect(get(id)?.mapUrl).toBe(expected);
});

test.each([
  [null, null, null],
  ["Somewhere", null, "Somewhere"],
  ["Somewhere", "gone", "Somewhere"],
  [null, "hall", "Town hall, Oldtown"],
  ["TH, Market 1", "hall", "Town hall, Oldtown"],
  ["Town hall, back door", "hall", "Town hall, Oldtown (Town hall, back door)"],
  ["Café, Oldtown", "town", "Café, Oldtown"],
  ["Oldtown, Land", "town", "Oldtown"],
  ["land", "land", "Land"],
])("the text %j at %j is shown as %j", (text, id, expected) => {
  expect(describe(text, id)).toBe(expected);
});

test("the address is added on request", () => {
  expect(describe(null, "hall", true)).toBe("Town hall, Market 1, Oldtown");
  expect(get("land")?.fullLabel).toBe("Land");
});
