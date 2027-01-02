import { describe, expect, test } from "vitest";

import { countryCode, countryName, readPostalAddress } from "./postal-address.ts";

describe("an address", () => {
  test.each<[string, string | null, string | null, string | null]>([
    ["Markt 1, 12345 Oldtown, Deutschland", "Markt 1", "Oldtown", "DE"],
    ["Markt 1\n12345 Oldtown\nGermany", "Markt 1", "Oldtown", "DE"],
    ["Town hall, Ring 12 a; 12345 Bad Oldtown", "Ring 12 a", "Bad Oldtown", null],
    ["Lange Straße 3-5 12345 Oldtown", "Lange Straße 3-5", "Oldtown", null],
    ["Platz 2, A-1010 Newtown", "Platz 2", "Newtown", "AT"],
    ["Platz 2, CH-3000 Newtown", "Platz 2", "Newtown", "CH"],
    ["Meadow behind the school, 12345 Oldtown", null, "Oldtown", null],
    ["Markt 1", "Markt 1", null, null],
    ["Markt 1, Oldtown, Österreich", "Markt 1", null, "AT"],
    ["Town hall", null, null, null],
    ["Deutschland", null, null, null],
    ["", null, null, null],
  ])("%j", (text, street, city, country) => {
    expect(readPostalAddress(text)).toMatchObject({ street, city, country });
  });
});

test("countries are known by their German and English names", () => {
  expect(["Deutschland", "GERMANY", "USA", "Schweiz", "Oldtown"].map(countryCode)).toEqual([
    "DE",
    "DE",
    "US",
    "CH",
    null,
  ]);
  expect(["DE", "AT", "ZZ", "x"].map(countryName)).toEqual([
    "Deutschland",
    "Österreich",
    null,
    null,
  ]);
});
