import type { ComponentProps } from "react";
import { expect, test, vi } from "vitest";

import messages from "../../../messages/de.json";
import { renderHtml } from "../../../test/support/render.tsx";
import { placeRow } from "../../../test/support/rows.ts";
import { PlaceList } from "./place-list.tsx";
import { PlacePage } from "./place-page.tsx";

vi.mock("./actions.ts", () => ({
  createPlacesAction: vi.fn(),
  deletePlaceAction: vi.fn(),
  movePlaceAction: vi.fn(),
  updatePlaceAction: vi.fn(),
}));

const texts = messages.admin.areas.places;
const country = placeRow("country", "Deutschland", "country");
const city = placeRow("city", "Musterstadt", "city", "country");
const hall = placeRow("hall", "Rathaus", "building", "city", {
  address: "Markt 1",
  latitude: 50.5,
  longitude: 11.25,
  aliases: ["Altes Rathaus", "Ratsgebäude"],
});
const room = placeRow("room", "Ratssaal", "room", "hall");
const all = [country, city, hall, room];

test("the list shows the tree down to the buildings", () => {
  const html = renderHtml(<PlaceList places={all} />);
  for (const id of ["country", "city", "hall"]) expect(html).toContain(`/admin/places/${id}"`);
  expect(html).not.toContain("/admin/places/room");
  expect(html).toContain("1 Ort darin");
  expect(renderHtml(<PlaceList places={[]} />)).toContain(texts.empty);
});

const page = (props: Partial<ComponentProps<typeof PlacePage>>) =>
  renderHtml(
    <PlacePage
      place={hall}
      places={all}
      kinds={["area", "building"]}
      kindsBelow={["floor", "room"]}
      moveTo={[]}
      changes={[]}
      {...props}
    />,
  );

test("the page of a building has its address and its rooms", () => {
  const html = page({});
  expect(html).toContain("Gebäude in Deutschland › Musterstadt");
  expect(html).toContain('value="Markt 1"');
  expect(html).toContain('value="50.5, 11.25"');
  expect(html).toContain("Altes Rathaus\nRatsgebäude");
  expect(html).toContain("/admin/places/room");
  expect(html).not.toContain(texts.move.title);
  expect(page({ moveTo: ["city"] })).toContain(texts.move.title);
});

test("a room has no address and nothing below it", () => {
  const html = page({ place: room, kinds: ["room"], kindsBelow: [] });
  expect(html).not.toContain(texts.address);
  expect(html).not.toContain(texts.below.title);
  expect(html).toContain('name="kind" value="room"');
});

test("a country is at the top", () => {
  expect(page({ place: country, kinds: ["country"], kindsBelow: ["city"] })).not.toContain(
    "Land in",
  );
});
