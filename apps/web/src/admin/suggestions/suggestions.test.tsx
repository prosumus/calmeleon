import { expect, test, vi } from "vitest";

import { renderHtml } from "../../../test/support/render.tsx";
import { eventRow } from "../../../test/support/rows.ts";
import messages from "../../../messages/de.json";
import type { SuggestedLabel, SuggestionState } from "../../server/suggestions.ts";
import { SuggestionList } from "./suggestion-list.tsx";

vi.mock("./actions.ts", () => ({ decideSuggestionAction: vi.fn(), setLimitsAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const texts = messages.admin.areas.suggestions;

const label = (changes: Partial<SuggestedLabel> = {}): SuggestedLabel => ({
  id: "1",
  kind: "unit",
  value: "music",
  score: 0.93,
  basedOn: [{ id: "other", title: "Chorprobe" }],
  others: 0,
  ...changes,
});
const state = (changes: Partial<SuggestionState> = {}): SuggestionState => ({
  kind: "unit",
  isEnabled: true,
  isShown: false,
  requiredDecisions: 200,
  requiredPrecision: 0.9,
  checked: 0,
  right: 0,
  checkedAt: null,
  accepted: 3,
  rejected: 1,
  ...changes,
});
const render = (suggestions: SuggestedLabel[], states: SuggestionState[] = [], count = 1) =>
  renderHtml(
    <SuggestionList
      items={suggestions.length > 0 ? [{ event: eventRow({ location: "Aula" }), suggestions }] : []}
      count={suggestions.length > 0 ? count : 0}
      units={new Map([["music", "Stadt › Musikschule"]])}
      states={states}
    />,
  );

test("says that nothing is suggested, and editors see no settings", () => {
  const html = render([]);
  expect(html).toContain(texts.empty);
  expect(html).not.toContain(texts.settings.requiredDecisions);
});

test("names the suggestion, how sure it is and what it is based on", () => {
  const html = render([label(), label({ id: "2", kind: "category", value: "Musik" })], [], 70);
  expect(html).toContain("<strong>Stadt › Musikschule</strong>");
  expect(html).toContain("<strong>Musik</strong>");
  expect(html).toMatch(/Übereinstimmung: 93\s%/);
  expect(html).toContain('href="/admin/events/other"');
  expect(html).toContain("Stadt › Musikschule für Konzert übernehmen");
  expect(html).toContain("Gezeigt werden die 1 sichersten.");
});

test("counts similar events that the user may not see", () => {
  expect(render([label({ others: 2 })])).toContain("und 2 weitere Veranstaltungen");
  expect(render([label({ basedOn: [], others: 1 })])).toContain(
    "1 Veranstaltung anderer Organisationen",
  );
});

test.each<[string, Partial<SuggestionState>, string[]]>([
  ["off", { isEnabled: false }, [texts.settings.off]],
  ["unchecked", {}, [texts.settings.unchecked]],
  [
    "without decisions",
    { checkedAt: new Date(0) },
    [texts.settings.hidden, texts.settings.noQuality],
  ],
  [
    "shown",
    { checkedAt: new Date(0), isShown: true, checked: 200, right: 190 },
    [texts.settings.shown, "Geprüft an 200 früheren Entscheidungen: 95", "Übernommen: 3"],
  ],
])("admins see the state of a kind that is %s", (_name, changes, expected) => {
  const html = render([], [state(changes)]);
  for (const text of expected) expect(html).toContain(text);
});

test("admins see what the model adds to the search for duplicates, without limits", () => {
  const html = render([], [state({ kind: "duplicate", isShown: true })]);
  expect(html).toContain(texts.settings.onReviewList);
  expect(html).toContain("waren 3 dieselbe Veranstaltung und 1 verschiedene");
  expect(html).not.toContain(texts.settings.requiredDecisions);
  expect(render([], [state({ kind: "duplicate", isEnabled: false })])).toContain(
    texts.settings.off,
  );
});
