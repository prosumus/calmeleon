import { expect, test } from "vitest";

import { formatCoordinates } from "../address/address-options.ts";
import { NewPlaces, PlaceSettings } from "./place-input.ts";

const id = "0b6f2f0e-7d4b-4c55-9d5f-0d1f4f1b7a10";

test("every line becomes a place", () => {
  const form = { parentId: id, kind: "room", names: " Raum 1\r\n\r\nRaum  2\nRaum 1" };
  expect(NewPlaces.parse(form)).toEqual([
    { parentId: id, kind: "room", name: "Raum 1" },
    { parentId: id, kind: "room", name: "Raum 2" },
  ]);
  expect(NewPlaces.parse({ ...form, parentId: "top", kind: "country" })[0]?.parentId).toBeNull();
  for (const invalid of [{ names: " \n" }, { kind: "ship" }, { parentId: "below" }]) {
    expect(NewPlaces.safeParse({ ...form, ...invalid }).success).toBe(false);
  }
});

const settings = { placeId: id, name: "Rathaus", kind: "building", aliases: "" };

test("fields that the form does not show are left alone", () => {
  expect(PlaceSettings.parse(settings)).toEqual({
    placeId: id,
    settings: { name: "Rathaus", kind: "building", aliases: [] },
  });
  expect(
    PlaceSettings.parse({ ...settings, address: " ", coordinates: "", mapUrl: "" }).settings,
  ).toMatchObject({ address: null, latitude: null, longitude: null, mapUrl: null });
});

test.each([
  ["50.9787, 11.0328", 50.9787, 11.0328],
  ["-33.8;151", -33.8, 151],
  [" 50 11.5 ", 50, 11.5],
])("reads the coordinates %o", (coordinates, latitude, longitude) => {
  const position = { latitude, longitude };
  expect(PlaceSettings.parse({ ...settings, coordinates }).settings).toMatchObject(position);
  const shown = formatCoordinates(position);
  expect(PlaceSettings.parse({ ...settings, coordinates: shown }).settings).toMatchObject(position);
});

test("the link to a map is a web page", () => {
  const mapUrl = "https://maps.app.goo.gl/abc";
  expect(PlaceSettings.parse({ ...settings, mapUrl }).settings).toMatchObject({ mapUrl });
  for (const invalid of ["javascript:alert(1)", "maps.google.com"]) {
    expect(PlaceSettings.safeParse({ ...settings, mapUrl: invalid }).success).toBe(false);
  }
});

test.each(["50", "50,9787, 11,0328", "91, 11", "50, 181", "north, east"])(
  "refuses the coordinates %o",
  (coordinates) => {
    const { error } = PlaceSettings.safeParse({ ...settings, coordinates });
    expect(error?.issues.map(({ path }) => path)).toEqual([["coordinates"]]);
  },
);
