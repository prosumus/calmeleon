import { expect, test } from "vitest";

import { boundsOf, type MapLocation, toMarkers } from "./map-markers.ts";

const location = (
  id: string,
  latitude: number,
  longitude: number,
  count = 1,
  kind: MapLocation["kind"] = "organisation",
): MapLocation => ({ id, kind, latitude, longitude, count });

test("locations with the same position share a marker", () => {
  const markers = toMarkers([
    location("a", 50, 8, 2),
    location("b", 51, 9),
    location("c", 50, 8, 3, "place"),
    location("d", 51, 9, 1, "position"),
  ]);

  expect(markers).toEqual([
    { id: "50,8", latitude: 50, longitude: 8, locationIds: ["a", "c"], count: 5, venues: 3 },
    { id: "51,9", latitude: 51, longitude: 9, locationIds: ["b", "d"], count: 2, venues: 1 },
  ]);
});

test("the bounds contain all markers, also west of Greenwich and south of the equator", () => {
  expect(boundsOf(toMarkers([location("a", 50, 8), location("b", -33, -70)]))).toEqual([
    -70, -33, 8, 50,
  ]);
});
