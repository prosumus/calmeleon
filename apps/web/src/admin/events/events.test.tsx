import type { CorrectableValues } from "@calmeleon/core";
import type { PublishedEvent } from "@calmeleon/db";
import { expect, test, vi } from "vitest";

import messages from "../../../messages/de.json";
import { renderHtml } from "../../../test/support/render.tsx";
import { eventRow, unitRow } from "../../../test/support/rows.ts";
import type { CorrectedField, EventDetails } from "../../server/events.ts";
import { EventList } from "./event-list.tsx";
import { EventPage } from "./event-page.tsx";
import { EventTimeText } from "./event-values.tsx";

vi.mock("./actions.ts", () => ({
  confirmCorrectionAction: vi.fn(),
  correctEventAction: vi.fn(),
  hideEventAction: vi.fn(),
  undoCorrectionAction: vi.fn(),
}));

const texts = messages.admin.areas.events;
const weekly = { rules: ["FREQ=WEEKLY"], additional: [], excluded: [] };

const values: CorrectableValues = {
  title: "Konzert",
  description: null,
  location: null,
  url: null,
  organizerName: null,
  categories: [],
  time: { allDay: true, startsOn: "2027-06-01", endsOn: "2027-06-02", timeZone: "Europe/Berlin" },
  status: "confirmed",
  visibility: "public",
  unitId: "music",
};

const own = (changes: Partial<NonNullable<CorrectedField["own"]>> = {}) => ({
  value: "Konzert",
  previousSource: "Konzert alt",
  isSourceChanged: false,
  idle: null,
  editor: "Ada",
  updatedAt: new Date("2027-01-01T11:00:00Z"),
  ...changes,
});

const page = (changes: Partial<EventDetails> = {}) =>
  renderHtml(
    <EventPage
      event={eventRow()}
      values={values}
      corrected={[]}
      sources={["Stadtkalender"]}
      series={null}
      occurrences={[]}
      units={[unitRow("city", "Stadt"), unitRow("music", "Musikschule", "city")]}
      moveTo={["music"]}
      changes={[]}
      {...changes}
    />,
  );

test.each([
  [{ allDay: true, startsOn: "2027-06-01", endsOn: "2027-06-02" }, "01.06.2027"],
  [{ allDay: true, startsOn: "2027-06-01", endsOn: "2027-06-04" }, "01.06.2027 bis 03.06.2027"],
  [["2027-06-01T16:00:00Z", "2027-06-01T18:00:00Z"], "01.06.2027, 18:00 bis 20:00"],
  [["2027-06-01T16:00:00Z", "2027-06-02T18:00:00Z"], "01.06.2027, 18:00 bis 02.06.2027, 20:00"],
  [["2027-06-01T16:00:00Z", "2027-06-01T16:00:00Z"], "01.06.2027, 18:00"],
] as const)("shows the time %j", (time, expected) => {
  const full =
    "allDay" in time
      ? time
      : { allDay: false as const, startsAt: time[0], endsAt: time[1], timeZone: "UTC" };
  expect(renderHtml(<EventTimeText time={full} />)).toBe(expected);
});

test("an event without corrections has the form and can be hidden", () => {
  const html = page();
  expect(html).toContain(texts.corrections.empty);
  expect(html).toContain("Quellen: Stadtkalender");
  expect(html).toContain(texts.form.allDay);
  expect(html).toContain(texts.hide.submit);
  expect(html).not.toContain(texts.form.seriesTime);
  expect(html).not.toContain(texts.chips.corrected);
});

test("a series has no fields for its time, and lists its changed occurrences", () => {
  const html = page({
    event: eventRow({ recurrence: weekly }),
    occurrences: [eventRow({ id: "moved", title: "" })],
  });
  expect(html).toContain(texts.form.seriesTime);
  expect(html).not.toContain(texts.form.allDay);
  expect(html).toContain('href="/admin/events/moved"');
  expect(html).toContain(texts.noTitle);
});

test("a changed occurrence names its series", () => {
  const html = page({
    event: eventRow({ seriesId: "series", recurrenceId: "2027-06-08" }),
    series: eventRow({ id: "series", title: "Chorprobe" }),
    corrected: [{ field: "title", source: "Probe", own: null }],
  });
  expect(html).toContain("Chorprobe");
  expect(html).toContain(texts.corrections.fromSeries);
  expect(html).not.toContain("Titel: Korrektur aufheben");
});

test("a correction shows its value and that of the source, and can be undone", () => {
  const html = page({
    corrected: [{ field: "unitId", source: null, own: own({ value: "city" }) }],
  });
  expect(html).toContain("Stadt");
  expect(html).toContain(texts.noUnit);
  expect(html).toContain("Ada, 01.01.2027, 12:00");
  expect(html).toContain("Organisation: Korrektur aufheben");
  expect(html).not.toContain(texts.corrections.confirm);
});

test("a changed source is shown next to what it said before", () => {
  const html = page({
    corrected: [
      {
        field: "categories",
        source: ["Chor", "Jazz"],
        own: own({ value: [], previousSource: ["Musik"], isSourceChanged: true, editor: null }),
      },
    ],
  });
  for (const text of [
    "Chor, Jazz",
    "Musik",
    texts.nothing,
    texts.corrections.sourceChanged,
    texts.corrections.confirm,
    texts.corrections.unknownEditor,
  ]) {
    expect(html).toContain(text);
  }
});

test.each([
  ["same", "status", "cancelled", texts.status.cancelled],
  ["unusable", "visibility", "private", texts.visibility.private],
] as const)("a correction without effect says why: %s", (idle, field, value, shown) => {
  const html = page({ corrected: [{ field, source: value, own: own({ value, idle }) }] });
  expect(html).toContain(texts.corrections.idle[idle]);
  expect(html).toContain(shown);
});

const list = (events: Partial<PublishedEvent>[], count = events.length, pageNumber = 1) =>
  renderHtml(
    <EventList
      query={{ q: "", show: "all", page: pageNumber }}
      items={events.map((changes) => ({ event: eventRow(changes), next: null }))}
      count={count}
      pageSize={50}
      units={new Map([["music", "Musikschule"]])}
    />,
  );

test("the list marks what is special about an event", () => {
  const html = list([
    { id: "a", title: "", unitId: null, recurrence: weekly },
    { id: "b", unitId: "music", status: "cancelled", visibility: "private", sourceValues: {} },
  ]);
  for (const text of [
    texts.noTitle,
    texts.noUnit,
    texts.chips.series,
    "Musikschule",
    texts.status.cancelled,
    texts.chips.notPublic,
    texts.chips.corrected,
    "2 Veranstaltungen",
  ]) {
    expect(html).toContain(text);
  }
  expect(html).not.toContain(texts.list.next);
});

test("the list has pages, and says when it is empty", () => {
  const html = list([{}], 120, 2);
  expect(html).toContain("Seite 2 von 3");
  expect(html).toContain('href="/admin/events?show=all"');
  expect(html).toContain('href="/admin/events?show=all&amp;page=3"');
  expect(list([])).toContain(texts.list.empty);
});
