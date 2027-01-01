import { expect, test } from "vitest";

import { sourceEvent } from "../../test/source-event.ts";
import type { SourceEvent } from "../events/source-event.ts";
import type { RuleSet } from "../rules/rule-set.ts";
import { compareResults } from "./compare-results.ts";
import { runPipeline } from "./pipeline.ts";

const merging: RuleSet["duplicates"] = [
  { name: "Same title", require: { title: "equal" }, verdict: "merge" },
];
const drop = (title: string): RuleSet["filter"] => [
  { name: "Drop", when: { title: { equals: title } }, action: "drop" },
];

/** IDs start with the source: "a1" is an event of source "a". */
function compare(
  events: Record<string, Partial<SourceEvent>>,
  before: Omit<RuleSet, "version">,
  after: Omit<RuleSet, "version">,
) {
  const run = (rules: Omit<RuleSet, "version">) =>
    runPipeline({
      sources: ["a", "b"].map((slug) => ({
        slug,
        priority: 0,
        timeZone: "Europe/Berlin",
        defaultUnit: "org",
        defaultPlace: null,
        publishable: true,
      })),
      events: Object.entries(events).map(([id, changes]) => ({
        id,
        source: id[0]!,
        event: sourceEvent({ uid: id, ...changes }),
      })),
      units: ["org", "org/music"],
      findPlace: (text) => ({ placeId: text, suggestion: null }),
      venueIds: new Set(),
      ruleSet: { version: 1, ...rules },
      decisions: [],
      window: { from: "2027-01-01T00:00:00Z", to: "2028-01-01T00:00:00Z" },
    });
  return compareResults(run(before), run(after));
}

const nothing = {
  dropped: [],
  restored: [],
  reassigned: [],
  merged: [],
  split: [],
  changed: [],
};

test("the same rules change nothing", () => {
  expect(compare({ a1: {}, b1: {} }, { duplicates: merging }, { duplicates: merging })).toEqual(
    nothing,
  );
});

test("lists dropped events, and restored ones the other way round", () => {
  const events = { a1: { title: "Internal" }, b1: {} };
  const rules = { filter: drop("Internal") };
  const event = { sourceEventIds: ["a1"], title: "Internal", unit: "org" };

  expect(compare(events, {}, rules)).toMatchObject({ ...nothing, dropped: [event] });
  expect(compare(events, rules, {})).toMatchObject({ ...nothing, restored: [event] });
});

test("an event that only loses one of its sources is not dropped", () => {
  const events = { a1: { location: "Hall" }, b1: { url: "https://example.org" } };
  const filter: RuleSet["filter"] = [
    { name: "No links", when: { url: { exists: true } }, action: "drop" },
  ];
  expect(compare(events, { duplicates: merging }, { duplicates: merging, filter })).toEqual(
    nothing,
  );
});

test("lists events with another unit", () => {
  const organiser: RuleSet["organiser"] = [
    { name: "Music", when: { title: { contains: "concert" } }, unit: "org/music" },
  ];
  expect(compare({ a1: {}, b1: { title: "Chess" } }, {}, { organiser })).toMatchObject({
    ...nothing,
    reassigned: [{ event: { sourceEventIds: ["a1"], unit: "org" }, unit: "org/music" }],
  });
});

test("lists merged events, and split ones the other way round", () => {
  const events = { a1: {}, b1: { description: "More" }, b2: { title: "Chess" } };
  const parts = [{ sourceEventIds: ["a1"] }, { sourceEventIds: ["b1"] }];
  const whole = { sourceEventIds: ["a1", "b1"], title: "Concert" };

  expect(compare(events, {}, { duplicates: merging })).toMatchObject({
    ...nothing,
    merged: [{ event: whole, from: parts }],
  });
  expect(compare(events, { duplicates: merging }, {})).toMatchObject({
    ...nothing,
    split: [{ event: whole, into: parts }],
  });
});

test("lists which contents change", () => {
  const transform: RuleSet["transform"] = [
    {
      name: "Shorter",
      when: { title: { contains: "concert" } },
      set: { title: { replace: "cert", with: "" }, location: { replace: "^.*$", with: "" } },
    },
  ];
  expect(compare({ a1: { location: "Hall" }, b1: { title: "Chess" } }, {}, { transform })).toEqual({
    ...nothing,
    changed: [
      {
        event: expect.objectContaining({ title: "Concert" }) as unknown,
        after: expect.objectContaining({ title: "Con" }) as unknown,
        fields: ["title", "location", "placeId"],
      },
    ],
  });
});

test("counts a series and its changed occurrences as one event when it is merged", () => {
  const recurrence = { rules: ["FREQ=WEEKLY;COUNT=3"], additional: [], excluded: [] };
  const change = { recurrenceId: "2027-01-21", title: "Concert outside" };
  const time = { allDay: true, startsOn: "2027-01-21", endsOn: "2027-01-22" } as const;
  const events = {
    a1: { uid: "a", recurrence },
    a2: { uid: "a", ...change, time },
    b1: { uid: "b", recurrence },
    b2: { uid: "b", ...change, time },
  };
  expect(compare(events, {}, { duplicates: merging })).toMatchObject({
    ...nothing,
    merged: [{ from: [{ sourceEventIds: ["a1"] }, { sourceEventIds: ["b1"] }] }],
  });

  // Without the changed occurrence the series loses a date, which is a change of its own.
  expect(compare(events, {}, { filter: drop("Concert outside") })).toMatchObject({
    dropped: [{ sourceEventIds: ["a2"] }, { sourceEventIds: ["b2"] }],
    changed: [{ fields: ["recurrence"] }, { fields: ["recurrence"] }],
  });
});
