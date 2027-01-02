import type { EventSummary, RuleSet } from "@calmeleon/core";
import type { StoredRuleSet } from "@calmeleon/db";
import type { RuleSetPreview } from "@calmeleon/pipeline";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";

import messages from "../../../messages/de.json";
import { formats } from "../../i18n/formats.ts";
import { withCurrent } from "./condition-editor.tsx";
import { startOf, withPart } from "./duplicate-form.tsx";
import { Preview } from "./preview.tsx";
import { otherKind } from "./rule-action.tsx";
import { RulesPage } from "./rules-page.tsx";
import { VersionPage } from "./version-page.tsx";

vi.mock("./actions.ts", () => ({ saveAction: vi.fn(), activateAction: vi.fn() }));

const texts = messages.admin.areas.rules;
const units = new Map([["city/music", "Stadt › Musikschule"]]);

const render = (children: ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider
      locale="de"
      messages={messages}
      formats={formats}
      timeZone="Europe/Berlin"
    >
      {children}
    </NextIntlClientProvider>,
  );

const version = (changes: Partial<StoredRuleSet> = {}): StoredRuleSet => ({
  id: "1",
  version: 1,
  document: { version: 1 },
  status: "draft",
  createdById: null,
  createdAt: new Date("2027-01-15T12:00:00Z"),
  updatedAt: new Date("2027-01-15T12:00:00Z"),
  activatedAt: null,
  ...changes,
});

describe("the editor", () => {
  const editor = (document?: RuleSet) => {
    const base = document ? version({ document, status: "active" }) : null;
    const sources = [{ slug: "feed", name: "Stadtkalender" }];
    return render(
      <RulesPage base={base} versions={base ? [base] : []} units={units} sources={sources} />,
    );
  };

  test("says what to do if there are no rules", () => {
    const html = editor();
    expect(html).toContain(texts.editor.noBase);
    expect(html).toContain(texts.editor.empty);
    expect(html).toContain(texts.versions.empty);
  });

  const when = {
    all: [{ source: { equals: "feed" } }, { source: { equals: "old" } }, { expression: "titel" }],
  };
  test.each<[string, RuleSet, string[]]>([
    [
      "conditions and their problems",
      { version: 1, filter: [{ name: "A", when, action: "drop" }] },
      [texts.action.drop, "Stadtkalender", "old (nicht vorhanden)", "Stelle: titel"],
    ],
    [
      "the name of an ICS property and what is wrong with it",
      {
        version: 1,
        filter: [
          { name: "A", when: { property: { name: "ATTENDEE", equals: "x" } }, action: "drop" },
        ],
      },
      [texts.condition.propertyName, "ATTENDEE", texts.problems["property-name"]],
    ],
    [
      "replacements",
      {
        version: 1,
        transform: [{ name: "A", when, set: { url: { replace: "(", with: "neu" } } }],
      },
      [texts.fields.url, "neu", texts.problems["invalid-pattern"]],
    ],
    [
      "a fixed unit",
      { version: 1, organiser: [{ name: "A", when, unit: "city/music" }] },
      ["Stadt › Musikschule"],
    ],
    [
      "an expression for the unit",
      { version: 1, organiser: [{ name: "A", when, unit: { expression: "1" } }] },
      [texts.problems["expression-result"], texts.expression.insertUnit],
    ],
    [
      "a rule for duplicates",
      {
        version: 1,
        duplicates: [
          {
            name: "A",
            require: { start: "equal", title: { similarity: 0.873 } },
            verdict: "merge",
          },
        ],
      },
      ["similarity: 0.873", texts.duplicates.verdicts.merge, texts.problems["numbers-required"]],
    ],
  ])("shows %s", (_, document, expected) => {
    const html = editor(document);
    for (const text of expected) expect(html).toContain(text);
  });

  test("keeps the unit when the way to name it changes", () => {
    const fixed = { kind: "fixed", path: "city/music" } as const;
    const expression = { kind: "expression", expression: '"city/music"' } as const;
    expect(otherKind(fixed, "fixed")).toBe(fixed);
    expect(otherKind(fixed, "expression")).toEqual(expression);
    expect(otherKind(expression, "fixed")).toEqual(fixed);
    expect(otherKind({ kind: "expression", expression: "title" }, "fixed").kind).toBe("fixed");
    expect(otherKind({ kind: "fixed", path: "" }, "expression")).toMatchObject({ expression: "" });
  });

  test("sets and removes what two events must have in common", () => {
    const require = { start: "equal" } as const;
    expect(withPart(require, "title", startOf("similar"))).toEqual({
      start: "equal",
      title: { similarity: 0.9, numbers: "equal" },
    });
    expect(withPart(require, "uid", startOf("equal"))).toEqual({ start: "equal", uid: "equal" });
    expect(withPart(require, "start", startOf("any"))).toEqual({});
  });

  test("offers a value that does not exist any more", () => {
    const options = [{ id: "a", label: "A" }];
    expect(withCurrent(options, "a", "?")).toBe(options);
    expect(withCurrent(options, "", "?")).toBe(options);
    expect(withCurrent(options, "b", "B?")).toEqual([...options, { id: "b", label: "B?" }]);
  });
});

describe("the versions", () => {
  test("the one in use is listed even if it is old", () => {
    const versions = Array.from({ length: 30 }, (_, index) =>
      version({ id: `v${index}`, version: 30 - index, status: index === 29 ? "active" : "draft" }),
    );
    const html = render(<RulesPage base={null} versions={versions} units={units} sources={[]} />);
    expect(html).toContain("/admin/rules/v19");
    expect(html).not.toContain("/admin/rules/v20");
    expect(html).toContain("/admin/rules/v29");
    expect(html).toContain("Gezeigt werden 21 von 30.");
  });

  test("only a version that is not in use has a preview and can be activated", () => {
    const draft = render(<VersionPage version={version()} preview="PREVIEW" />);
    expect(draft).toContain("PREVIEW");
    expect(draft).toContain(texts.activate.submit);

    const active = version({ status: "active", activatedAt: new Date("2027-01-16T12:00:00Z") });
    const html = render(<VersionPage version={active} preview="PREVIEW" />);
    expect(html).toContain("16.01.2027");
    expect(html).not.toContain("PREVIEW");
    expect(html).not.toContain(texts.activate.submit);
  });
});

describe("the preview", () => {
  const event = (title: string | null, unit: string | null = null): EventSummary => ({
    sourceEventIds: ["1"],
    title,
    time: { allDay: true, startsOn: "2027-06-01", endsOn: "2027-06-02" },
    unit,
  });
  const preview = (changes: Partial<RuleSetPreview> = {}) =>
    render(
      <Preview
        units={units}
        preview={{
          dropped: [],
          restored: [],
          reassigned: [],
          merged: [],
          split: [],
          changed: [],
          possibleDuplicates: { before: 3, after: 5 },
          failures: [],
          ...changes,
        }}
      />,
    );

  test("says if nothing changes", () => {
    const html = preview();
    expect(html).toContain(texts.preview.nothing);
    expect(html).toContain("3 bisher, 5 danach");
  });

  test.each<[Partial<RuleSetPreview>, string[]]>([
    [{ dropped: [event("A"), event(null)] }, ["2 Veranstaltungen verschwinden", "Ohne Titel"]],
    [{ restored: [event("A", "city/music")] }, ["1 Veranstaltung kommt hinzu", "Musikschule"]],
    [
      { reassigned: [{ event: event("A", "city/music"), unit: null }] },
      ["Bisher: Stadt › Musikschule. Danach: Nicht zugeordnet."],
    ],
    [{ merged: [{ event: event("A"), from: [event("A"), event("B")] }] }, ["Aus „A“, „B“"]],
    [{ split: [{ event: event("A"), into: [event("A"), event("B")] }] }, ["Wird zu „A“, „B“"]],
    [
      { changed: [{ event: event("A"), after: event("B"), fields: ["title", "url"] }] },
      ["Geändert: Titel, Link. Neuer Titel: „B“."],
    ],
    [
      { changed: [{ event: event("A"), after: event("A"), fields: ["location"] }] },
      ["Geändert: Ortsangabe.</p>"],
    ],
    [
      { failures: [{ section: "filter", rule: "R", code: "expression-failed", events: 2 }] },
      ["„R“: Der Ausdruck scheitert bei 2 Veranstaltungen."],
    ],
  ])("lists %o", (changes, expected) => {
    const html = preview(changes);
    for (const text of expected) expect(html).toContain(text);
  });

  test("shows only the first events of a long list, but counts all", () => {
    const html = preview({ dropped: Array.from({ length: 51 }, (_, i) => event(`Title ${i}.`)) });
    expect(html).toContain("51 Veranstaltungen verschwinden");
    expect(html).toContain("Title 49.");
    expect(html).not.toContain("Title 50.");
    expect(html).toContain("Gezeigt werden die ersten 50.");
  });
});
