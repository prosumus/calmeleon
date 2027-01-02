import type { PublicPlace } from "@calmeleon/core";
import type { PublicEvent } from "@calmeleon/db";
import { expect, test } from "vitest";

import { renderHtml } from "../../test/support/render.tsx";
import { unitRow } from "../../test/support/rows.ts";
import { locateEvents } from "./event-locations.ts";
import type { CalendarEntry } from "./load-calendar.ts";
import { MapSection } from "./map-section.tsx";

const units = [
  unitRow("city", "Stadt", null, { address: "Marktplatz 1", latitude: 50, longitude: 8 }),
  unitRow("school", "Musikschule", "city"),
  unitRow("choir", "Chor", "school", { latitude: 51, longitude: 9 }),
  unitRow("club", "Verein"),
];

const entry = (
  id: string,
  unitId: string | null,
  day = "2027-03-01",
  place: Partial<PublicPlace> | null = null,
): CalendarEntry => ({
  event: { id, title: id, unitId, status: "confirmed", where: null, place } as PublicEvent,
  occurrence: {
    startsAt: `${day}T18:00:00Z`,
    endsAt: `${day}T19:00:00Z`,
    startsOn: null,
    endsOn: null,
  },
  unit: null,
});

test("an event is at the address of its organisation, or of the nearest one above it", () => {
  const { locations, missing } = locateEvents(
    [entry("a", "choir"), entry("b", "school"), entry("c", "city")],
    units,
  );

  expect(locations.map(({ name, events }) => [name, events.map(({ event }) => event.id)])).toEqual([
    ["Chor", ["a"]],
    ["Stadt", ["b", "c"]],
  ]);
  expect(missing).toEqual([]);
});

test("the place of an event counts more than its organisation, if it has coordinates", () => {
  const hall = { id: "hall", label: "Halle", address: "Ring 2", latitude: 52, longitude: 10 };
  const located = locateEvents(
    [
      entry("Messe", "city", undefined, hall),
      entry("Fest", "city", undefined, { ...hall, id: "town", latitude: null, longitude: null }),
    ],
    units,
  );

  expect(located.locations).toMatchObject([
    { kind: "place", name: "Halle", address: "Ring 2", latitude: 52, longitude: 10 },
    { kind: "organisation", name: "Stadt" },
  ]);
  const html = renderHtml(
    <MapSection isFiltered content={{ view: "map", isComplete: true, ...located }} />,
  );
  expect(html).toContain("Halle");
  expect(html.match(/Der Veranstaltungsort kann/g)).toHaveLength(1);
});

test("an event without a place is at the coordinates from its source", () => {
  const at = (id: string, where: string | null, place: Partial<PublicPlace> | null = null) => {
    const located = entry(id, "city", undefined, place);
    return {
      ...located,
      event: { ...located.event, where, position: { latitude: 53, longitude: 11 } },
    };
  };
  const hall = { id: "hall", label: "Halle", address: null, latitude: 52, longitude: 10 };
  const located = locateEvents(
    [at("Lauf", "Große Wiese"), at("Picknick", null), at("Messe", null, hall)],
    units,
  );

  expect(located.locations).toMatchObject([
    { kind: "position", name: "Große Wiese", latitude: 53, longitude: 11 },
    { kind: "position", name: null },
    { kind: "place", name: "Halle" },
  ]);
  const html = renderHtml(
    <MapSection isFiltered content={{ view: "map", isComplete: true, ...located }} />,
  );
  expect(html.match(/Große Wiese/g)).toHaveLength(1);
  expect(html).toContain("Ort ohne Namen");
  expect(html).not.toContain("Der Veranstaltungsort kann");
});

test("a series is there once, with its first date and the number of others", () => {
  const dates = ["2027-03-01", "2027-03-08", "2027-03-15"];
  const { locations } = locateEvents(
    dates.map((day) => entry("a", "city", day)),
    units,
  );

  expect(locations[0]!.events).toMatchObject([
    { occurrence: { startsAt: "2027-03-01T18:00:00Z" }, more: 2 },
  ]);
});

test("the page lists what is on the map and what is not", () => {
  const located = locateEvents(
    [entry("Konzert", "school"), entry("Ausflug", "club"), entry("Treffen", null)],
    units,
  );
  const html = renderHtml(
    <MapSection isFiltered content={{ view: "map", isComplete: false, ...located }} />,
  );

  expect(html).toContain("1 Veranstaltung auf der Karte");
  expect(html).toContain("Marktplatz 1");
  expect(html).toContain("Adresse der Organisation.");
  expect(html).toContain("Nicht auf der Karte (2)");
  expect(html.indexOf("Ausflug")).toBeGreaterThan(html.indexOf("Nicht auf der Karte"));
  expect(html).toContain("nur die nächsten 1.000 Termine");
});

test("without any position there is no map, and nothing comes from OpenFreeMap", () => {
  const located = locateEvents([entry("Ausflug", "club")], units);
  const html = renderHtml(
    <MapSection isFiltered content={{ view: "map", isComplete: true, ...located }} />,
  );

  expect(html).toContain("sind Koordinaten bekannt");
  expect(html).not.toContain("OpenFreeMap");
  expect(html).toContain("Ausflug");
});

test("a filter without events says so", () => {
  const html = renderHtml(
    <MapSection
      isFiltered
      content={{ view: "map", isComplete: true, ...locateEvents([], units) }}
    />,
  );

  expect(html).toContain("Zu diesem Filter stehen keine Veranstaltungen an.");
});
