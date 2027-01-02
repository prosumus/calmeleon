import type { FeedOrganizerData, FeedPlaceData } from "@calmeleon/core";
import { expect, test, vi } from "vitest";

import messages from "../../../messages/de.json";
import { renderHtml } from "../../../test/support/render.tsx";
import { RecordList } from "./record-list.tsx";
import { RecordPage } from "./record-page.tsx";

vi.mock("./actions.ts", () => ({ linkFeedRecordAction: vi.fn() }));

const texts = messages.admin.feedRecords;
const updatedAt = new Date("2027-01-15T12:00:00Z");
const place: FeedPlaceData = {
  uid: "p1",
  name: "Großer Saal",
  shortName: null,
  address: "Markt 1",
  latitude: 50.5,
  longitude: 11,
  accuracy: "CITY",
};
const organizer: FeedOrganizerData = {
  uid: "o1",
  name: null,
  shortName: "MS",
  email: "ms@example.org",
  phone: "123",
  url: "https://example.org/ms",
  address: null,
  latitude: null,
  longitude: null,
};
const labels = new Map([["hall", "Rathaus"]]);

test("the list has what is not linked, and what is linked with its target", () => {
  const html = renderHtml(
    <RecordList
      kind="place"
      labels={labels}
      records={[
        { id: "1", data: place, updatedAt, targetId: null },
        { id: "2", data: { ...place, name: "Foyer" }, updatedAt, targetId: "hall" },
      ]}
    />,
  );
  expect(html).toContain('href="/admin/places/feeds/1"');
  expect(html).toContain("Markt 1");
  expect(html).toContain("Verknüpft mit: Rathaus");
  expect(renderHtml(<RecordList kind="organizer" labels={labels} records={[]} />)).toContain(
    texts.empty,
  );
});

test("the page shows everything that is known, and a suggestion", () => {
  const common = { id: "1", updatedAt, targets: [...labels], changes: [] };
  const open = renderHtml(
    <RecordPage kind="place" {...common} data={place} targetId={null} suggestion="hall" />,
  );
  for (const text of ["Großer Saal", "Markt 1", "50.5, 11 (CITY)", texts.place.suggestion]) {
    expect(open).toContain(text);
  }
  expect(open).not.toContain(texts.unlink);

  const linked = renderHtml(
    <RecordPage
      kind="organizer"
      {...common}
      data={organizer}
      targetId="hall"
      suggestion={null}
      place={{ targetId: null, targets: [], suggestion: null }}
    />,
  );
  for (const text of [
    "MS",
    "ms@example.org",
    "123",
    "o1",
    texts.unlink,
    texts.organizerPlace.link,
  ]) {
    expect(linked).toContain(text);
  }
  expect(linked).toContain('href="https://example.org/ms"');
  expect(linked).not.toContain(`>${texts.fields.address}<`);

  const hostile = renderHtml(
    <RecordPage
      kind="organizer"
      {...common}
      data={{ ...organizer, url: "javascript:alert(1)" }}
      targetId={null}
      suggestion={null}
    />,
  );
  expect(hostile).toContain("javascript:alert(1)");
  expect(hostile).not.toContain('href="javascript');
});
