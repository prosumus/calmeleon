import { describe, expect, test } from "vitest";

import { sourceEvent } from "../../test/source-event.ts";
import type { SourceEvent } from "../events/source-event.ts";
import { createRuleEngine } from "./engine.ts";
import { parseRuleSet, type Condition, type RuleSet } from "./rule-set.ts";

const units = ["org", "org/music", "org/sport"];
const defaultUnits = new Map([["city", "org"]]);

function run(
  sections: Omit<RuleSet, "version">,
  changes: Partial<SourceEvent> = {},
  source = "city",
) {
  const parsed = parseRuleSet({ version: 1, ...sections }, { units });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.problems));
  const engine = createRuleEngine(parsed.ruleSet, { units, defaultUnits });
  return engine.apply({ event: sourceEvent(changes), source });
}

const drops = (when: Condition, changes: Partial<SourceEvent> = {}) =>
  run({ filter: [{ name: "Rule", when, action: "drop" }] }, changes).droppedBy !== null;

const always: Condition = { source: { exists: true } };
const never: Condition = { source: { exists: false } };
const broken: Condition = { expression: 'categories[0] == "a"' };

describe("operators", () => {
  test.each<[Condition, string | null, boolean]>([
    [{ title: { equals: "ÜBUNG" } }, "Übung", true],
    [{ title: { equals: "Übung" } }, "Die Übung", false],
    [{ title: { equals: "U\u0308bung" } }, "Übung", true],
    [{ title: { contains: "INTERN" } }, "Internationales Winterfest", true],
    [{ title: { contains: "a.c" } }, "abc", false],
    [{ title: { containsWord: "intern" } }, "Internationales Winterfest", false],
    [{ title: { containsWord: "intern" } }, "Nur intern!", true],
    [{ title: { containsWord: "intern" } }, "internes, aber intern", true],
    [{ title: { containsWord: "gr" } }, "Größe", false],
    [{ title: { containsWord: "übung" } }, "Die Übung", true],
    [{ title: { containsWord: "bung" } }, "Übung", false],
    [{ title: { containsWord: "A1" } }, "Kurs A12", false],
    [{ title: { containsWord: "𝒜" } }, "𝒜𝒜 x𝒜", false],
    [{ title: { containsWord: "offenes Atelier" } }, "Offenes Atelier 2027", true],
    [{ title: { matches: "^kurs [ab]\\d$" } }, "Kurs B1", true],
    [{ title: { matches: "^kurs [ab]\\d$" } }, "Kurs B12", false],
    [{ title: { exists: true } }, "A", true],
    [{ title: { exists: true } }, null, false],
    [{ title: { exists: false } }, null, true],
    [{ title: { exists: false } }, "A", false],
    [{ expression: 'title == "A"' }, "A", true],
    [{ expression: 'title == "a"' }, "A", false],
  ])("%j on %j gives %j", (when, title, expected) => {
    expect(drops(when, { title })).toBe(expected);
  });

  test.each(["equals", "contains", "containsWord", "matches"])(
    "%s does not apply to a missing field",
    (operator) => {
      expect(drops({ location: { [operator]: "a" } })).toBe(false);
      expect(drops({ categories: { [operator]: "a" } })).toBe(false);
    },
  );
});

describe("fields", () => {
  const event = {
    title: "1",
    description: "2",
    location: "3",
    contact: "4",
    url: "5",
    categories: ["6", "7"],
    organizer: { name: "8", address: "mailto:music@example.org" },
    organizerDetails: { shortName: "9", uid: "10", email: "11", phone: "12", url: "23" },
    coOrganizers: [
      { name: "13", shortName: null, uid: null, email: null, phone: null, url: null },
      { name: null, shortName: "14", uid: "15", email: "16", phone: "17", url: "24" },
    ],
    locationDetails: { shortName: "18", uid: "19", address: "20" },
    position: { latitude: 52.5, longitude: 13, accuracy: "CITY" },
    properties: { "X-SCRATCH": ["21", "22"] },
  };

  test.each<[Condition]>([
    [{ title: { equals: "1" } }],
    [{ description: { equals: "2" } }],
    [{ location: { equals: "3" } }],
    [{ contact: { equals: "4" } }],
    [{ url: { equals: "5" } }],
    [{ categories: { equals: "6" } }],
    [{ categories: { equals: "7" } }],
    [{ organizer: { equals: "8" } }],
    [{ organizer: { equals: "music@example.org" } }],
    [{ source: { equals: "city" } }],
    [{ organizerShort: { equals: "9" } }],
    [{ organizerUid: { equals: "10" } }],
    [{ organizerEmail: { equals: "11" } }],
    [{ organizerPhone: { equals: "12" } }],
    [{ organizerUrl: { equals: "23" } }],
    [{ coOrganizer: { equals: "13" } }],
    [{ coOrganizerShort: { equals: "14" } }],
    [{ coOrganizerUid: { equals: "15" } }],
    [{ coOrganizerEmail: { equals: "16" } }],
    [{ coOrganizerPhone: { equals: "17" } }],
    [{ coOrganizerUrl: { equals: "24" } }],
    [{ locationShort: { equals: "18" } }],
    [{ locationUid: { equals: "19" } }],
    [{ locationAddress: { equals: "20" } }],
    [{ geo: { equals: "52.5;13" } }],
    [{ geoAccuracy: { equals: "CITY" } }],
    [{ property: { name: "X-SCRATCH", equals: "22" } }],
    [{ property: { name: "x-scratch", matches: "^21$" } }],
    [{ property: { name: "SUMMARY", equals: "1" } }],
    [{ property: { name: "X-LOCATION-UID", equals: "19" } }],
    [{ property: { name: "CONSTRUCTOR", exists: false } }],
    [{ expression: 'property("X-SCRATCH") == "21" && property("X-OTHER") == ""' }],
    [{ expression: 'organizerUid == "10" && coOrganizerUid.exists(u, u == "15")' }],
  ])("%j", (when) => {
    expect(drops(when, event)).toBe(true);
  });

  test("several in one condition must all apply", () => {
    expect(drops({ title: { equals: "1" }, location: { equals: "3" } }, event)).toBe(true);
    expect(drops({ title: { equals: "1" }, location: { equals: "4" } }, event)).toBe(false);
  });

  test("an organiser without a name or address", () => {
    const organizer = { name: null, address: null };
    expect(drops({ organizer: { exists: true } }, { organizer })).toBe(false);
  });
});

describe("combinations", () => {
  test.each<[string, Condition, boolean]>([
    ["all: true, true", { all: [always, always] }, true],
    ["all: true, false", { all: [always, never] }, false],
    ["any: false, true", { any: [never, always] }, true],
    ["any: false, false", { any: [never, never] }, false],
    ["not: true", { not: always }, false],
    ["not: false", { not: never }, true],
    ["nested", { not: { any: [never, { all: [always, { not: always }] }] } }, true],
    // A failed expression must never make a rule apply, not even through "not".
    ["failed", broken, false],
    ["not: failed", { not: broken }, false],
    ["all: true, failed", { all: [always, broken] }, false],
    ["not all: failed, false", { not: { all: [broken, never] } }, true],
    ["any: failed, true", { any: [broken, always] }, true],
    ["not any: failed, false", { not: { any: [broken, never] } }, false],
  ])("%s", (_name, when, expected) => {
    expect(drops(when)).toBe(expected);
  });
});

test("the first filter that applies drops the event and ends the run", () => {
  const outcome = run({
    filter: [
      { name: "A", when: never, action: "drop" },
      { name: "B", when: always, action: "drop" },
      { name: "C", when: always, action: "drop" },
    ],
    transform: [{ name: "D", when: always, set: { title: { replace: ".*", with: "x" } } }],
    organiser: [{ name: "E", when: always, unit: "org" }],
  });
  expect(outcome).toMatchObject({
    droppedBy: { section: "filter", index: 1, name: "B" },
    event: { title: "Concert" },
    transformedBy: [],
    unit: null,
  });
});

describe("transform rules", () => {
  const replace = (pattern: string, replacement: string) => ({
    replace: pattern,
    with: replacement,
  });

  test("run in order, and later sections see the result", () => {
    const outcome = run(
      {
        transform: [
          { name: "A", when: always, set: { title: replace("^library: ", "") } },
          { name: "B", when: { title: { equals: "Reading" } }, set: { title: replace("$", "!") } },
          { name: "C", when: always, set: { title: replace("z", "") } },
        ],
        organiser: [{ name: "D", when: { title: { equals: "Reading!" } }, unit: "org/music" }],
      },
      { title: "Library: Reading" },
    );
    expect(outcome.event.title).toBe("Reading!");
    expect(outcome.transformedBy.map(({ name }) => name)).toEqual(["A", "B"]);
    expect(outcome.unit).toBe("org/music");
  });

  test("leave the given event as it is", () => {
    const event = Object.freeze(sourceEvent({ categories: ["a"], title: "a" }));
    const ruleSet: RuleSet = {
      version: 1,
      transform: [
        {
          name: "A",
          when: always,
          set: { title: replace("a", "b"), categories: replace("a", "b") },
        },
      ],
    };
    const engine = createRuleEngine(ruleSet, { units, defaultUnits });
    expect(engine.apply({ event, source: "city" }).event).toEqual({
      ...event,
      title: "b",
      categories: ["b"],
    });
    expect(event).toEqual(sourceEvent({ categories: ["a"], title: "a" }));
  });

  test("turn emptied values into missing ones", () => {
    const everything = replace("x+", " ");
    const set = {
      title: everything,
      location: everything,
      categories: everything,
      organizer: everything,
    };
    const change = (changes: Partial<SourceEvent>) =>
      run({ transform: [{ name: "A", when: always, set }] }, changes).event;

    expect(
      change({ title: "x", categories: ["x", "a", "ax"], organizer: { name: "x", address: null } }),
    ).toMatchObject({ title: null, location: null, categories: ["a"], organizer: null });
    expect(change({ organizer: { name: "x", address: "mailto:a@example.org" } }).organizer).toEqual(
      {
        name: null,
        address: "mailto:a@example.org",
      },
    );
  });

  test("report a text that would become too long and keep it", () => {
    const title = "a".repeat(60_000);
    const outcome = run(
      { transform: [{ name: "A", when: always, set: { title: replace("a", "aa") } }] },
      { title },
    );
    expect(outcome.event.title).toBe(title);
    expect(outcome.transformedBy).toEqual([]);
    expect(outcome.failures).toMatchObject([{ code: "text-too-long", rule: { name: "A" } }]);
  });
});

describe("organiser rules", () => {
  test("the first match wins", () => {
    const outcome = run({
      organiser: [
        { name: "A", when: never, unit: "org" },
        { name: "B", when: always, unit: "org/music" },
        { name: "C", when: always, unit: "org/sport" },
      ],
    });
    expect(outcome).toMatchObject({ unit: "org/music", assignedBy: { index: 1, name: "B" } });
  });

  test("without a match the source's default applies", () => {
    const organiser = [{ name: "A", when: never, unit: "org/music" }];
    expect(run({ organiser })).toMatchObject({ unit: "org", assignedBy: null, failures: [] });
    expect(run({ organiser }, {}, "other")).toMatchObject({ unit: null, assignedBy: null });
    expect(run({})).toMatchObject({ unit: "org", droppedBy: null });
  });

  test("an expression can name the unit", () => {
    const unit = { expression: 'title.startsWith("Football") ? "org/sport" : "org/music"' };
    const organiser = [{ name: "A", when: always, unit }];
    expect(run({ organiser }, { title: "Football" }).unit).toBe("org/sport");
    expect(run({ organiser }, { title: "Concert" }).unit).toBe("org/music");
  });

  test("an unknown unit or a failed expression is reported and the next rule tried", () => {
    const outcome = run({
      organiser: [
        { name: "A", when: always, unit: { expression: '"org/" + title' } },
        { name: "B", when: always, unit: { expression: "categories[0]" } },
        { name: "C", when: broken, unit: "org" },
        { name: "D", when: always, unit: "org/sport" },
      ],
    });
    expect(outcome).toMatchObject({ unit: "org/sport", assignedBy: { name: "D" } });
    expect(outcome.failures.map(({ code, rule }) => [code, rule.name])).toEqual([
      ["unknown-unit", "A"],
      ["expression-failed", "B"],
      ["expression-failed", "C"],
    ]);
  });

  test("a unit deleted after the check does not apply", () => {
    const ruleSet: RuleSet = {
      version: 1,
      organiser: [{ name: "A", when: always, unit: "org/deleted" }],
    };
    const outcome = createRuleEngine(ruleSet, { units, defaultUnits }).apply({
      event: sourceEvent(),
      source: "city",
    });
    expect(outcome).toMatchObject({ unit: "org", failures: [{ code: "unknown-unit" }] });
  });
});
