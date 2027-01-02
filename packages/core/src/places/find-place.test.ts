import { describe, expect, test } from "vitest";

import { createPlaceFinder, type KnownPlace, locationKey } from "./find-place.ts";
import type { PlaceKind } from "./place-tree.ts";

const place = (
  id: string,
  kind: PlaceKind,
  parentId: string | null,
  name: string,
  aliases: string[] = [],
  address: string | null = null,
): KnownPlace => ({ id, kind, parentId, name, aliases, address });

const places = [
  place("de", "country", null, "Deutschland", ["Germany"]),
  place("town", "city", "de", "Musterstadt"),
  place("halle", "city", "de", "Halle"),
  place("other", "city", "de", "Beispielburg"),
  place("hall", "building", "town", "Rathaus", ["Altes Rathaus"], "Marktstraße 1"),
  place("hall-1", "room", "hall", "Raum 1"),
  place("hall-2", "room", "hall", "Raum 2.14"),
  place("hall-eg", "floor", "hall", "Erdgeschoss", ["EG"]),
  place("hall-saal", "room", "hall-eg", "Ratssaal"),
  place("school", "building", "town", "Volkshochschule", ["VHS"]),
  place("school-1", "room", "school", "Raum 1"),
  place("school-foyer", "room", "school", "Foyer"),
  place("theatre", "building", "town", "Theater"),
  place("gym", "building", "town", "Turnhalle"),
  place("other-gym", "building", "other", "Turnhalle"),
  place("stadt-halle", "building", "town", "Gasthof Stadt Halle"),
  place("campus", "area", "town", "Campus Nord"),
  place("campus-a", "building", "campus", "Haus A"),
  place("campus-stage", "room", "campus", "Bühne"),
];
const find = createPlaceFinder(places, [
  { text: locationKey("Online, per Zoom"), placeId: null },
  { text: locationKey("Raum 1"), placeId: "school-1" },
]);
const certain = (placeId: string | null, suggestion: string | null = null) => ({
  placeId,
  suggestion,
});

describe("a certain place", () => {
  test.each([
    ["Rathaus", "hall"],
    ["RATHAUS, Musterstadt", "hall"],
    ["Ratssaal im Rathaus", "hall-saal"],
    ["Rathaus, EG, Ratssaal, Marktstr. 1, 99999 Musterstadt, Deutschland", "hall-saal"],
    ["Marktstrasse 1, Musterstadt", "hall"],
    ["Altes Rathaus (Raum 2.14)", "hall-2"],
    ["Rathaus, Raum 1", "hall-1"],
    ["VHS Raum 1", "school-1"],
    ["Haus A, Campus Nord", "campus-a"],
    ["Bühne, Campus Nord", "campus-stage"],
    ["Turnhalle Beispielburg", "other-gym"],
    // The name of the inn contains that of another town.
    ["Gasthof Stadt Halle, Musterstadt", "stadt-halle"],
    ["Halle, Saale", "halle"],
  ])("is found in %o", (text, expected) => {
    expect(find(text, null)).toEqual(certain(expected));
  });
});

describe("further fields of a source", () => {
  test.each<[string | null, string | null, string | null, string | null]>([
    // They make a place certain that the text only suggests, or more precise.
    ["Turnhalle", "VHS", "Musterstadt", null],
    ["Großer Saal", null, "Marktstr. 1, 99999 Musterstadt", "hall"],
    ["Musterstadt", null, "Marktstr. 1, 99999 Musterstadt", "hall"],
    ["Rathaus, Musterstadt", "Ratssaal", null, "hall-saal"],
    [null, "VHS", null, "school"],
    // They never lead away from what the text says for certain.
    ["Theater, Musterstadt", null, "Marktstr. 1, Musterstadt", "theatre"],
    ["Theater, Musterstadt", "Turnhalle", "Beispielburg", "theatre"],
    // A decision by a person counts more.
    ["Raum 1", null, "Marktstr. 1, Musterstadt", "school-1"],
    ["Online, per Zoom", null, "Marktstr. 1, Musterstadt", null],
    // No name is found across two fields.
    ["Haus", "A", "Campus Nord, Musterstadt", "campus"],
  ])("%o with %o and %o is %o", (text, shortName, address, expected) => {
    expect(find(text, null, { shortName, address }).placeId).toBe(expected);
  });

  test("help with the suggestion, and leave the place of the source if they are empty", () => {
    expect(find("Großer Saal", null, { shortName: "Foyer", address: null })).toEqual(
      certain(null, "school-foyer"),
    );
    const nothing = { shortName: null, address: null };
    expect(find(null, "hall", nothing)).toEqual(certain("hall"));
    expect(find("Turnhalle", "town", nothing)).toEqual(find("Turnhalle", "town"));
  });
});

describe("an unknown part", () => {
  test.each([
    ["Rathaus, Raum 7, Musterstadt", "hall", null],
    ["Rathaus, Foyer, Musterstadt", "hall", null],
    ["Bibliothek, Musterstadt", "town", null],
    ["Rathaus, Raum 2, Musterstadt", "hall", null],
    ["Rathaus, Raum 1 b, Musterstadt", "hall", null],
    ["Marktstraße 1a, Musterstadt", "town", null],
    ["Ratssaal, Musterstadt", "town", "hall-saal"],
    ["Rathaus oder Theater, Musterstadt", "town", null],
  ])("makes %o less precise", (text, expected, suggestion) => {
    expect(find(text, null)).toEqual(certain(expected, suggestion));
  });
});

describe("an uncertain place", () => {
  test.each([
    // Nobody knows whether this is another town.
    ["Rathaus Nachbarstadt", "hall"],
    ["Rathaus, Zimmer 5", "hall"],
    ["Ratssaal", "hall-saal"],
    ["Rathaus, Beispielburg oder Musterstadt", "hall"],
    ["Turnhalle", null],
    ["Halle 3, Messe", null],
    ["Irgendwo in Deutschland", null],
    ["Musterstadt und Beispielburg", null],
    ["Waldlichtung", null],
  ])("is not assigned for %o", (text, suggestion) => {
    expect(find(text, null)).toEqual(certain(null, suggestion));
  });
});

describe("the place of the source", () => {
  test("counts for events without a text", () => {
    for (const text of [null, " ", "-"]) expect(find(text, "gym")).toEqual(certain("gym"));
    expect(find(null, null)).toEqual(certain(null));
  });

  test("decides between equal names, but does not replace what the text says", () => {
    expect(find("Turnhalle", "town")).toEqual(certain("gym"));
    expect(find("Turnhalle", "other-gym")).toEqual(certain("other-gym"));
    expect(find("Waldlichtung", "town")).toEqual(certain(null));
    expect(find("Rathaus", "other")).toEqual(certain(null, "hall"));
    expect(find("Rathaus, Musterstadt", "other")).toEqual(certain("hall"));
  });
});

test("a decision counts for every spelling of the text", () => {
  expect(find("ONLINE per Zoom!", "town")).toEqual(certain(null));
  expect(find("Raum 1", null)).toEqual(certain("school-1"));
});

test("keys leave out case, punctuation and the spelling of street", () => {
  expect(locationKey("  Karl-Marx-Straße 5 ")).toBe(locationKey("KARL MARX STR. 5"));
  expect(locationKey("Raum C-12")).toBe("raum c-12");
  expect(locationKey("…")).toBe("");
});

test("very long texts take no long time", () => {
  const start = Temporal.Now.instant().epochMilliseconds;
  find("a".repeat(100_000), null);
  find("1.".repeat(50_000), null);
  expect(Temporal.Now.instant().epochMilliseconds - start).toBeLessThan(500);
});
