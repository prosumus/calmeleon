import type { PublicOccurrence, PublishedCalendar } from "@calmeleon/db";
import { expect, test, vi } from "vitest";

import messages from "../../../messages/de.json";
import { renderHtml } from "../../../test/support/render.tsx";
import { CalendarForm } from "./calendar-form.tsx";
import { CalendarList } from "./calendar-list.tsx";
import { CalendarPage } from "./calendar-page.tsx";
import { PreviewList } from "./preview-list.tsx";

vi.mock("./actions.ts", () => ({
  deleteCalendarAction: vi.fn(),
  previewCalendarAction: vi.fn(),
  saveCalendarAction: vi.fn(),
  setCalendarEnabledAction: vi.fn(),
}));

const texts = messages.admin.areas.calendars;
const calendar: PublishedCalendar = {
  id: "calendar",
  slug: "musik",
  name: "Musik",
  ownerUnitId: "city",
  enabled: true,
  filter: { unit: ["city", "gone"], "-category": ["Probe"] },
  createdAt: new Date(0),
  updatedAt: new Date(0),
};
const choices = {
  units: [
    ["city", "Stadt"],
    ["gone", null],
  ] as [string, string | null][],
  sources: [],
  places: [],
  categories: [["Probe", "Probe"]] as [string, string][],
};
const occurrence = (id: string, dates: Partial<PublicOccurrence["occurrence"]> = {}) => ({
  event: { id, title: `Event ${id}`, timeZone: "Europe/Berlin" } as PublicOccurrence["event"],
  occurrence: {
    startsAt: "2027-06-01T17:00:00Z",
    endsAt: "2027-06-01T19:00:00Z",
    startsOn: null,
    endsOn: null,
    ...dates,
  },
  unit: null,
});

test("the list says what is switched off", () => {
  const html = renderHtml(
    <CalendarList
      calendars={[calendar, { ...calendar, id: "off", enabled: false }]}
      units={new Map([["city", "Stadt"]])}
      canAdd
    />,
  );
  expect(html).toContain("Zuständig: Stadt");
  expect(html.split(`>${texts.disabled}<`)).toHaveLength(2);
  expect(renderHtml(<CalendarList calendars={[]} units={new Map()} canAdd />)).toContain(
    texts.empty,
  );
  expect(renderHtml(<CalendarList calendars={[]} units={new Map()} canAdd={false} />)).toContain(
    texts.noUnits,
  );
});

test("the page shows link, filter and events", () => {
  const page = (changes: Partial<PublishedCalendar>) =>
    renderHtml(
      <CalendarPage
        calendar={{ ...calendar, ...changes }}
        owner="Stadt"
        feedUrl="https://example.org/feeds/musik.ics"
        choices={choices}
        preview={{ items: [{ ...occurrence("a"), unit: "Stadt › Chor" }], hasMore: false }}
        changes={[]}
      />,
    );
  const html = page({});
  expect(html).toContain("https://example.org/feeds/musik.ics");
  expect(html).toContain(`Stadt, ${texts.form.missing}`);
  expect(html).toContain("Probe");
  expect(html).toContain("01.06.2027, 19:00");
  expect(html).toContain("Stadt › Chor");
  expect(html).not.toContain(texts.disabledHint);
  expect(page({ enabled: false, filter: {} })).toContain(texts.form.noFilter);
  expect(page({ enabled: false })).toContain(texts.disabledHint);
});

test("the form offers the link only for a new calendar", () => {
  const form = (existing?: PublishedCalendar) =>
    renderHtml(
      <CalendarForm
        {...(existing && { calendar: existing })}
        units={[["city", "Stadt"]]}
        choices={choices}
      />,
    );
  expect(form()).toContain('name="slug"');
  const html = form(calendar);
  expect(html).not.toContain('name="slug"');
  expect(html).toContain('name="calendarId"');
});

test("the preview shows each date, and whether there are more", () => {
  const allDay = occurrence("b", { startsOn: "2027-06-02", endsOn: "2027-06-04" });
  const html = renderHtml(<PreviewList items={[occurrence("a"), allDay]} hasMore />);
  expect(html).toContain("02.06.2027 bis 03.06.2027");
  expect(html).toContain("Die nächsten 2 Termine");
  expect(renderHtml(<PreviewList items={[allDay]} hasMore={false} />)).toContain(
    "Ein kommender Termin",
  );
  expect(renderHtml(<PreviewList items={[]} hasMore={false} />)).toContain(texts.preview.empty);
});
