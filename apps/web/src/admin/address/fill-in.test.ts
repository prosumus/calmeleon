import { expect, test } from "vitest";

import { fillIn } from "./fill-in.ts";

const found = {
  label: "Markt 1, 12345 Oldtown",
  city: "Musterstadt",
  country: "DE",
  street: "Markt 1",
  position: { latitude: 50.5, longitude: 11.25 },
  googlePlaceId: "ChIJ-1",
  mapUrl: "https://www.google.com/maps/search/?api=1",
  isPartial: false,
};
const form = new FormData();
form.set("address", "markt");
form.set("coordinates", "1, 2");
const google = { googlePlaceId: found.googlePlaceId, mapUrl: found.mapUrl };

test("what was found replaces what was typed", () => {
  const position = { coordinates: "50.5, 11.25", googleCoordinates: "50.5, 11.25" };
  expect(fillIn(found, form, false)).toEqual({ ...google, ...position, address: found.label });
  expect(fillIn(found, form, true)).toEqual({ ...google, ...position, address: "Markt 1" });
  expect(fillIn({ ...found, street: null }, form, true).address).toBe("markt");
});

test("without coordinates, only the place and its link are kept", () => {
  expect(fillIn({ ...found, position: null }, form, false)).toEqual({
    ...google,
    address: "markt",
    coordinates: "1, 2",
    googleCoordinates: "",
  });
});
