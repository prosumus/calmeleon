import type { ComponentProps } from "react";
import { expect, test, vi } from "vitest";

import messages from "../../../messages/de.json";
import { renderHtml } from "../../../test/support/render.tsx";
import { placeRow } from "../../../test/support/rows.ts";
import { PlaceList } from "./place-list.tsx";
import { PlacePage } from "./place-page.tsx";

vi.mock("./actions.ts", () => ({
  createPlacesAction: vi.fn(),
  decidePlaceTextAction: vi.fn(),
  undoPlaceTextAction: vi.fn(),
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

const noTexts = { open: [], openCount: 0, decisions: [] };

test("the list shows the tree down to the buildings", () => {
  const html = renderHtml(<PlaceList places={all} texts={noTexts} />);
  for (const id of ["country", "city", "hall"]) expect(html).toContain(`/admin/places/${id}"`);
  expect(html).not.toContain("/admin/places/room");
  expect(html).toContain("1 Ort darin");
  expect(renderHtml(<PlaceList places={[]} texts={noTexts} />)).toContain(texts.empty);
});

test("the list shows open and decided texts", () => {
  const decision = { text: "online", original: "Online", placeId: null, decidedById: null };
  const html = renderHtml(
    <PlaceList
      places={all}
      texts={{
        open: [
          { text: "Ratssaal, 1. OG", events: 3, placeId: null, suggestion: "room" },
          { text: "Halle, Musterstadt", events: 1, placeId: "city", suggestion: null },
        ],
        openCount: 5,
        decisions: [{ id: "1", ...decision, createdAt: new Date(0), updatedAt: new Date(0) }],
      }}
    />,
  );
  expect(html).toContain("Ratssaal, 1. OG");
  expect(html).toContain("3 Veranstaltungen");
  expect(html).toContain(texts.texts.suggestion);
  expect(html).toContain("Bisher: Deutschland › Musterstadt");
  expect(html).toContain("Die häufigsten 2 von 5");
  expect(html).toContain("Online: Entscheidung aufheben");
  expect(html).not.toContain(texts.texts.empty);
});

const page = (props: Partial<ComponentProps<typeof PlacePage>>) =>
  renderHtml(
    <PlacePage
      place={hall}
      places={all}
      kinds={["area", "building"]}
      kindsBelow={["floor", "room"]}
      moveTo={[]}
      canLookUp={false}
      changes={[]}
      {...props}
    />,
  );

test("an address can be looked up only with a key for Google", () => {
  const lookup = messages.admin.address.lookup.submit;
  expect(page({})).not.toContain(lookup);
  expect(page({ canLookUp: true })).toContain(lookup);
});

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
