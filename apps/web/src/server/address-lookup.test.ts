import { expect, test } from "vitest";

import { withOrigin } from "./address-lookup.ts";

const byHand = { coordinatesFromGoogle: false, googlePlaceId: null };
const fromGoogle = { coordinatesFromGoogle: true, googlePlaceId: "ChIJ-1" };
const position = { latitude: 50.5, longitude: 11.25 };

test.each([
  [position, { ...position, ...byHand }],
  [
    { ...position, ...fromGoogle },
    { ...position, ...fromGoogle },
  ],
  [
    { latitude: null, longitude: null },
    { latitude: null, longitude: null, ...byHand },
  ],
  [{ mapUrl: "https://example.org" }, { mapUrl: "https://example.org", googlePlaceId: null }],
  [{ address: "Markt 1" }, { address: "Markt 1" }],
])("%j becomes %j", (changes, expected) => {
  expect(withOrigin(changes)).toEqual(expected);
});
