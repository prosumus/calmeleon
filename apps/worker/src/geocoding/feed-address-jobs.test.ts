import type { FoundAddress } from "@calmeleon/db";
import { expect, test } from "vitest";

import { certainAddress } from "./feed-address-jobs.ts";

const found: FoundAddress = {
  ...{ label: "Markt 1, 12345 Oldtown", street: "Markt 1", city: "Oldtown", country: "DE" },
  ...{
    position: { latitude: 50, longitude: 11 },
    googlePlaceId: "g",
    mapUrl: "https://maps.example.org",
    isPartial: false,
  },
};
const certain = (...results: Partial<FoundAddress>[]) =>
  certainAddress({ ok: true, found: results.map((each) => ({ ...found, ...each })) });

test("an address counts only if it leaves no doubt about the town", () => {
  const { street, city, country, position, googlePlaceId, mapUrl } = found;
  const expected = { street, city, country, position, googlePlaceId, mapUrl };
  expect(certain({})).toEqual(expected);
  expect(certain({}, { city: null }, { street: "Markt 2" })).toEqual(expected);
  expect(certain({ position: null })).toEqual({ ...expected, position: null, street: null });
  expect(certain()).toBeNull();
  expect(certain({ city: null })).toBeNull();
  expect(certain({ country: null })).toBeNull();
  expect(certain({ isPartial: true })).toBeNull();
  expect(certain({}, { city: "Newtown" })).toBeNull();
  expect(certain({}, { country: "AT" })).toBeNull();
});
