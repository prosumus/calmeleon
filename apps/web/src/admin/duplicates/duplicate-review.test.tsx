import { NO_FURTHER_FIELDS, type SourceEvent } from "@calmeleon/core";
import type { StoredPossibleDuplicate } from "@calmeleon/db";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";

import messages from "../../../messages/de.json";
import { formats } from "../../i18n/formats.ts";
import type { Compared, ComparedEvent } from "../../server/duplicates.ts";
import { DuplicateReview } from "./duplicate-review.tsx";

vi.mock("./actions.ts", () => ({ decideAction: vi.fn(), undoAction: vi.fn() }));

const texts = messages.admin.areas.duplicates;

const side = (changes: Partial<SourceEvent> = {}, unitId: string | null = null): ComparedEvent => ({
  sourceName: "Stadtkalender",
  unitId,
  event: {
    uid: "1",
    recurrenceId: null,
    title: null,
    description: null,
    location: null,
    organizer: null,
    contact: null,
    categories: [],
    url: null,
    status: "confirmed",
    visibility: "public",
    time: { allDay: true, startsOn: "2027-06-01", endsOn: "2027-06-02" },
    recurrence: null,
    ...NO_FURTHER_FIELDS,
    raw: "",
    ...changes,
  },
});

const pair = (
  changes: Partial<Compared<StoredPossibleDuplicate>> = {},
): Compared<StoredPossibleDuplicate> => ({
  id: "1",
  firstId: "a",
  secondId: "b",
  reason: "rule",
  rule: "Ähnliche Titel",
  similarity: 0,
  createdAt: new Date(0),
  updatedAt: new Date(0),
  first: side(),
  second: side(),
  ...changes,
});

const render = (items: Compared<StoredPossibleDuplicate>[], count = items.length) =>
  renderToStaticMarkup(
    <NextIntlClientProvider
      locale="de"
      messages={messages}
      formats={formats}
      timeZone="Europe/Berlin"
    >
      <DuplicateReview
        possible={{ items, count }}
        decisions={{ items: [], count: 0 }}
        units={new Map([["music", "Stadt › Musikschule"]])}
      />
    </NextIntlClientProvider>,
  );

test("says that there is nothing to decide", () => {
  const html = render([]);
  expect(html).toContain(texts.open.empty);
  expect(html).toContain(texts.decided.empty);
});

test.each(["numbers", "dates", "group", "meaning"] as const)("explains the reason %s", (reason) => {
  expect(render([pair({ reason })])).toContain(texts.reasons[reason]);
});

test("replaces what is missing and marks what is special", () => {
  const html = render([pair()]);
  expect(html).toContain(texts.event.noTitle);
  expect(html).toContain(texts.event.unknown);
  expect(html).toContain(texts.event.noUnit);
  expect(html).not.toContain(texts.event.series);

  const recurrence = { rules: ["FREQ=DAILY"], additional: [], excluded: [] };
  const special = render([
    pair({ first: side({ recurrence, visibility: "private" }, "music"), similarity: 0.87 }),
  ]);
  for (const text of [texts.event.series, texts.event.notPublic, "Stadt › Musikschule"]) {
    expect(special).toContain(text);
  }
  expect(special).toMatch(/87\s%/);
});

test("says how many pairs are not shown", () => {
  expect(render([pair()], 120)).toContain("Gezeigt werden die 1 ähnlichsten.");
});
