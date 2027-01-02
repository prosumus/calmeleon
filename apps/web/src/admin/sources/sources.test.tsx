import { NO_FURTHER_FIELDS, type SourceEvent } from "@calmeleon/core";
import type { StoredSourceEvent } from "@calmeleon/db";
import type { ComponentProps } from "react";
import { describe, expect, test, vi } from "vitest";

import messages from "../../../messages/de.json";
import { renderHtml } from "../../../test/support/render.tsx";
import { auditRow, runRow, sourceRow } from "../../../test/support/rows.ts";
import { FeedTest } from "./feed-test.tsx";
import { RunList } from "./run-list.tsx";
import { SourceForm } from "./source-form.tsx";
import { SourceList } from "./source-list.tsx";
import { SourcePage } from "./source-page.tsx";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("./actions.ts", () => ({
  acceptRemovalsAction: vi.fn(),
  deleteSourceAction: vi.fn(),
  requestSyncAction: vi.fn(),
  saveSourceAction: vi.fn(),
  setSourceEnabledAction: vi.fn(),
  testSourceAction: vi.fn(),
}));

const texts = messages.admin.areas.sources;
const units = new Map([["city", "Stadt"]]);

describe("the list of sources", () => {
  const list = (props: Partial<ComponentProps<typeof SourceList>> = {}) =>
    renderHtml(<SourceList sources={[]} units={units} canAdd {...props} />);

  test("links to each source and says how it is doing", () => {
    const html = list({
      sources: [{ source: sourceRow(), lastRun: runRow({ outcome: "failed" }) }],
    });

    expect(html).toMatch(/<a [^>]*href="\/admin\/sources\/source"[^>]*>Stadtkalender<\/a>/);
    expect(html).toContain(texts.status.failed);
    expect(
      list({ sources: [{ source: sourceRow({ ownerUnitId: null }), lastRun: null }] }),
    ).toContain(texts.noOwner);
    expect(html).toContain("Zuständig: Stadt");
    expect(html).toContain("Letzter Abruf: 01.01.2027, 12:00");
    expect(html).not.toContain(texts.noPermission);
    expect(html).not.toContain("secret");
  });

  test("marks sources that may not be published", () => {
    const source = sourceRow({ publishPermission: null });
    expect(list({ sources: [{ source, lastRun: null }] })).toContain(texts.noPermission);
  });

  test("offers a new source only with a unit for it", () => {
    expect(list()).toContain("/admin/sources/new");
    expect(list()).toContain(texts.empty);
    const without = list({ canAdd: false });
    expect(without).not.toContain("/admin/sources/new");
    expect(without).toContain(texts.noUnits);
  });
});

describe("the page of a source", () => {
  const page = (props: Partial<ComponentProps<typeof SourcePage>> = {}) =>
    renderHtml(
      <SourcePage
        source={sourceRow()}
        runs={[]}
        eventCount={0}
        events={[]}
        changes={[]}
        units={units}
        {...props}
      />,
    );

  test("leads to the events without a unit if the source gives them none", () => {
    const html = page({ source: sourceRow({ ownerUnitId: null }) });
    expect(html).toContain(texts.noOwner);
    expect(html).toContain('href="/admin/events?show=without-unit"');
    for (const source of [sourceRow(), sourceRow({ ownerUnitId: null, defaultUnitId: "city" })]) {
      expect(page({ source })).not.toContain(texts.unassigned);
    }
  });

  const stored = (id: string, changes: Partial<SourceEvent>): StoredSourceEvent => ({
    id,
    sourceId: "source",
    contentHash: "1",
    removedAt: null,
    eventId: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    event: {
      uid: id,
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
      time: { allDay: true, startsOn: "2027-06-05", endsOn: "2027-06-06" },
      recurrence: null,
      ...NO_FURTHER_FIELDS,
      raw: "",
      ...changes,
    },
  });

  test("of a new source has nothing yet", () => {
    const html = page();

    expect(html).toContain(texts.status.new);
    expect(html).toContain(texts.events.empty);
    expect(html).toContain(texts.runs.empty);
    expect(html).toContain(texts.sync.pause);
    expect(html).not.toContain(texts.noPermissionHint);
  });

  test("shows the events as the source delivers them", () => {
    const html = page({
      eventCount: 1234,
      events: [
        stored("1", { title: "Sommerfest" }),
        stored("2", { time: { allDay: true, startsOn: "2027-06-05", endsOn: "2027-06-08" } }),
        stored("3", {
          title: "Probe",
          status: "cancelled",
          visibility: "private",
          recurrence: { rules: ["FREQ=WEEKLY"], additional: [], excluded: [] },
          time: {
            allDay: false,
            startsAt: "2027-06-05T22:30:00Z",
            endsAt: "2027-06-05T23:30:00Z",
            timeZone: "Europe/Berlin",
          },
        }),
      ],
    });

    expect(html).toContain("3 von 1.234");
    expect(html).toContain("Sommerfest");
    expect(html).toContain(">05.06.2027<");
    expect(html).toContain(texts.events.untitled);
    expect(html).toContain("05.06.2027 bis 07.06.2027");
    expect(html).toContain("06.06.2027, 00:30");
    for (const note of ["series", "private", "cancelled"] as const) {
      expect(html).toContain(`>${texts.events[note]}<`);
    }
  });

  test("asks for an agreement only while the latest run is held", () => {
    const held = runRow({ outcome: "held", removed: 12 });
    const html = page({ runs: [held] });
    expect(html).toContain("fehlten 12 künftige Veranstaltungen");
    expect(html).toContain("12 Veranstaltungen entfernen");
    expect(html).toContain('name="removals" value="12"');

    expect(page({ runs: [runRow({ id: "later" }), held] })).not.toContain(texts.held.title);
  });

  test("offers to go on with a paused source, and misses the permission", () => {
    const html = page({ source: sourceRow({ enabled: false, publishPermission: null }) });

    expect(html).toContain(texts.sync.resume);
    expect(html).toContain('name="enabled" value="true"');
    expect(html).toContain(texts.sync.pausedHint);
    expect(html).toContain(texts.noPermissionHint);
  });

  test("shows who changed what", () => {
    const entry = auditRow({ action: "source.updated", details: { url: "…", other: "1" } });
    const html = page({ changes: [{ entry, actor: "Ada", target: "Stadtkalender" }] });

    expect(html).toContain("Geändert: ICS-Link, other");
    expect(html).toContain("01.01.2027, 12:00 · Ada");
  });
});

test("the runs are explained", () => {
  const html = renderHtml(
    <RunList
      runs={[
        runRow({ id: "1", received: 10, added: 3, changed: 2, removed: 1, skipped: 4 }),
        runRow({ id: "2", outcome: "held", received: 5, removed: 9 }),
        runRow({ id: "3", outcome: "unchanged" }),
        runRow({ id: "4", outcome: "failed", error: "http-status: It answered with 403" }),
        runRow({ id: "5", outcome: "failed", error: "from-a-newer-version: x" }),
      ]}
    />,
  );

  expect(html).toContain("10 gelesen, 3 neu, 2 geändert, 1 entfernt");
  expect(html).toContain("4 fehlerhaft");
  expect(html).toContain("5 gelesen, 9 würden entfernt");
  expect(html).toContain(texts.runs.outcome.unchanged);
  expect(html).toContain("(Status 403)");
  expect(html).toContain(texts.errors["internal-error"]);
});

describe("the form of a source", () => {
  const choices = [
    ["city", "Stadt"],
    ["music", "Musikschule"],
  ] as const;

  test("has the settings of the source, also an unusual interval", () => {
    const html = renderHtml(
      <SourceForm
        source={sourceRow({ intervalMinutes: 45, priority: 7 })}
        units={choices}
        mayOmitUnit
        places={[["hall", "Musterstadt › Rathaus"]]}
        defaultTimeZone="UTC"
      />,
    );

    expect(html).toContain('name="sourceId" value="source"');
    expect(html).toContain('value="https://example.org/secret.ics"');
    expect(html).toContain("Alle 45 Minuten");
    expect(html).toContain('value="7"');
    expect(html).toContain('value="Europe/Berlin"');
  });

  test("starts with the only possible unit and the usual time zone", () => {
    const form = (props: Pick<ComponentProps<typeof SourceForm>, "units" | "mayOmitUnit">) =>
      renderHtml(<SourceForm {...props} places={[]} defaultTimeZone="UTC" />);
    const html = form({ units: [choices[0]], mayOmitUnit: false });

    expect(html).not.toContain('name="sourceId"');
    expect(html).toContain('value="UTC"');
    expect(html).not.toContain(texts.form.choose);
    expect(html).toContain(texts.form.ownerUnitIdHint);
    expect(form({ units: choices, mayOmitUnit: false })).toContain(texts.form.choose);

    // For an admin "none" is another choice, and the only one before there are units.
    expect(form({ units: [choices[0]], mayOmitUnit: true })).toContain(texts.form.choose);
    const first = form({ units: [], mayOmitUnit: true });
    expect(first).not.toContain(texts.form.choose);
    expect(first).toContain(texts.form.ownerUnitIdHintAdmin);
  });
});

describe("the test of a link", () => {
  const html = (props: Partial<ComponentProps<typeof FeedTest>>) =>
    renderHtml(<FeedTest isPending={false} {...props} />);

  test("says what was found", () => {
    const time = { allDay: true, startsOn: "2027-06-05", endsOn: "2027-06-06" } as const;
    const found = html({
      result: {
        ok: true,
        name: "Stadt",
        events: 1,
        skipped: 2,
        samples: [{ title: "Sommerfest", time }],
      },
    });
    expect(found).toContain("1 Veranstaltung gefunden");
    expect(found).toContain("Name des Kalenders: Stadt");
    expect(found).toContain("2 fehlerhafte Einträge werden ausgelassen.");
    expect(found).toContain("Sommerfest");

    const empty = html({ result: { ok: true, name: null, events: 0, skipped: 0, samples: [] } });
    expect(empty).toContain("keine Veranstaltungen gefunden");
    expect(empty).not.toContain("ausgelassen");
  });

  test("says what is wrong", () => {
    expect(html({ isPending: true })).toContain(texts.test.running);
    expect(html({ error: "Kein Recht" })).toContain("Kein Recht");
    expect(html({ result: { ok: false, error: "no-answer: x" } })).toContain(
      texts.errors["no-answer"],
    );
    expect(html({})).not.toContain("<p");
  });
});
