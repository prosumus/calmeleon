import { expect, test } from "vitest";

import { canBeBelow, hasAddress, kindsBelow, placeChains, placeKinds } from "./place-tree.ts";

test("only countries are at the top, and every other kind has a place below another", () => {
  expect(kindsBelow(null)).toEqual(["country"]);
  for (const kind of placeKinds.filter((kind) => kind !== "country")) {
    expect(placeKinds.some((parent) => canBeBelow(kind, parent))).toBe(true);
  }
});

test("a building can have rooms with or without floors", () => {
  expect(kindsBelow("building")).toEqual(["area", "floor", "room"]);
  expect(kindsBelow("floor")).toEqual(["area", "room"]);
  expect(kindsBelow("room")).toEqual([]);
  expect(canBeBelow("building", "room")).toBe(false);
});

test("floors and rooms have the address of their building", () => {
  expect(placeKinds.filter(hasAddress)).toEqual(["area", "building"]);
});

const place = (id: string, kind: (typeof placeKinds)[number], parentId: string | null) => ({
  id,
  kind,
  name: id,
  parentId,
});

test("a chain leads from a place to the top, whatever the order of the list", () => {
  const chains = placeChains([
    place("hall", "room", "town-hall"),
    place("town-hall", "building", "city"),
    place("city", "city", "country"),
    place("country", "country", null),
  ]);
  expect(chains.get("hall")?.map(({ id }) => id)).toEqual(["hall", "town-hall", "city", "country"]);
  expect(chains.get("country")).toHaveLength(1);
  expect(() => placeChains([place("hall", "room", "gone")])).toThrow(/missing/);
});
