import * as fc from "fast-check";
import { describe, expect, test } from "vitest";

import { sourceEvent } from "../../test/source-event.ts";
import type { SourceEvent } from "../events/source-event.ts";
import type { RuleSet } from "../rules/rule-set.ts";
import { runPipeline, type PipelineInput, type PipelineSource } from "./pipeline.ts";

const source = (slug: string, changes: Partial<PipelineSource> = {}): PipelineSource => ({
  slug,
  priority: 0,
  timeZone: "Europe/Berlin",
  defaultUnit: null,
  defaultPlace: null,
  publishable: true,
  ...changes,
});

const at = (startsAt: string, endsAt = startsAt): SourceEvent["time"] => ({
  allDay: false,
  startsAt,
  endsAt,
  timeZone: "Europe/Berlin",
});

const similar: RuleSet = {
  version: 1,
  duplicates: [
    {
      name: "Similar title",
      require: { start: "equal", title: { similarity: 0.9, numbers: "equal" } },
      verdict: "merge",
    },
  ],
};

const run = (changes: Partial<PipelineInput>) =>
  runPipeline({
    sources: [source("low"), source("high", { priority: 1 })],
    events: [],
    units: ["org", "org/music"],
    findPlace: (text, nearId) => ({
      placeId: text === null ? nearId : text === "Town hall" ? "hall" : null,
      suggestion: null,
    }),
    venueIds: new Set(["hall"]),
    ruleSet: similar,
    decisions: [],
    window: { from: "2027-01-01T00:00:00Z", to: "2028-01-01T00:00:00Z" },
    ...changes,
  });

/** An event of the source that its ID starts with: "low-1". */
const event = (id: string, changes: Partial<SourceEvent> = {}) => ({
  id,
  source: id.split("-")[0]!,
  event: sourceEvent({ uid: id, ...changes }),
});

describe("merging", () => {
  test("takes each field from the source with the highest priority that has it", () => {
    const { events } = run({
      events: [
        event("low-1", {
          title: "concert",
          description: "With a choir",
          location: "Hall",
          url: "https://example.org/low",
          organizer: { name: "Choir", address: null },
          categories: ["Choir"],
          status: "tentative",
        }),
        event("high-1", {
          title: "Concert",
          location: "Town hall",
          organizer: { name: "info@example.org", address: "mailto:info@example.org" },
        }),
      ],
    });

    expect(events).toEqual([
      {
        title: "Concert",
        description: "With a choir",
        location: "Town hall",
        url: "https://example.org/low",
        organizerName: "Choir",
        categories: ["Choir"],
        time: { allDay: true, startsOn: "2027-01-14", endsOn: "2027-01-15" },
        timeZone: "Europe/Berlin",
        status: "confirmed",
        visibility: "public",
        recurrence: null,
        unit: null,
        placeId: "hall",
        position: null,
        sourceEventIds: ["high-1", "low-1"],
        changes: [],
      },
    ]);
  });

  test("takes the end from another source if the first has none", () => {
    const start = "2027-03-01T17:00:00Z";
    const { events } = run({
      events: [
        event("high-1", { time: at(start) }),
        event("low-1", { time: at(start, "2027-03-01T19:00:00Z") }),
      ],
    });
    expect(events).toMatchObject([{ time: at(start, "2027-03-01T19:00:00Z") }]);
  });

  test("takes the unit from the first event that has one", () => {
    const { events } = run({
      sources: [source("low", { defaultUnit: "org/music" }), source("high", { priority: 1 })],
      events: [event("low-1"), event("high-1")],
    });
    expect(events).toMatchObject([{ unit: "org/music" }]);
  });

  describe("coordinates of a source", () => {
    const position = { latitude: 50.5, longitude: 11.25 };
    const of = (accuracy: "EXACT" | "CITY" | "ORGANIZER" | null, ruleSet?: RuleSet) =>
      run({
        events: [event("high-1"), event("low-1", { position: { ...position, accuracy } })],
        ...(ruleSet && { ruleSet }),
      }).events[0]?.position;

    test("are taken only if they are those of the event", () => {
      expect(of("EXACT")).toEqual(position);
      expect(of(null)).toEqual(position);
      expect(of("CITY")).toBeNull();
      expect(of("ORGANIZER")).toBeNull();
    });
  });

  test("the address of a source tells the place, also in a merged event", () => {
    const locationDetails = { uid: null, shortName: "Town hall", address: null };
    const merged = run({
      sources: [source("high", { priority: 2, defaultPlace: "school" }), source("low")],
      events: [event("high-1"), event("low-1", { locationDetails })],
      findPlace: (_, nearId, hints) => ({
        placeId: hints?.shortName === "Town hall" ? "hall" : nearId,
        suggestion: null,
      }),
    });
    expect(merged.events).toMatchObject([{ placeId: "hall" }]);
  });

  describe("with links of admins", () => {
    const links = { places: new Map([["p", "linked"]]), units: new Map([["o", "org/music"]]) };
    const locationDetails = { uid: "p", shortName: null, address: null };
    const organizerDetails = { uid: "o", shortName: null, email: null, phone: null, url: null };
    const sources = [source("low", { defaultUnit: "org", defaultPlace: "hall" })];
    const only = (changes: Partial<SourceEvent>, input: Partial<PipelineInput> = {}) =>
      run({ sources, links, events: [event("low-1", changes)], ...input }).events[0];

    test("the UID of a place decides before its text", () => {
      expect(only({ location: "Town hall", locationDetails })).toMatchObject({ placeId: "linked" });
      const unknown = { ...locationDetails, uid: "x" };
      expect(only({ location: "Town hall", locationDetails: unknown })).toMatchObject({
        placeId: "hall",
      });
    });

    test("an event without a text keeps its linked place in a merged event", () => {
      const merged = run({
        links,
        events: [event("high-1", { location: "Elsewhere" }), event("low-1", { locationDetails })],
      });
      expect(merged.events).toMatchObject([{ location: "Elsewhere", placeId: "linked" }]);
    });

    test("the organiser decides before the default unit, but after the rules", () => {
      expect(only({ organizerDetails })).toMatchObject({ unit: "org/music" });
      expect(only({ organizerDetails: { ...organizerDetails, uid: "x" } })?.unit).toBe("org");
      const coOrganizers = [{ name: null, ...organizerDetails }];
      expect(only({ coOrganizers })?.unit).toBe("org");
      const ruleSet: RuleSet = {
        version: 1,
        organiser: [{ name: "All", when: { title: { exists: true } }, unit: "org" }],
      };
      expect(only({ organizerDetails }, { ruleSet })?.unit).toBe("org");
    });
  });

  test("takes the place from a text rather than from the source", () => {
    const sources = [source("low"), source("high", { priority: 1, defaultPlace: "office" })];
    const placeWith = (low: string | null, high: string | null) =>
      run({
        sources,
        events: [event("low-1", { location: low }), event("high-1", { location: high })],
      }).events.map(({ placeId }) => placeId);
    expect(placeWith(null, null)).toEqual(["office"]);
    expect(placeWith("Town hall", null)).toEqual(["hall"]);
    expect(placeWith("Somewhere", null)).toEqual([null]);
    expect(placeWith("Town hall", "Somewhere")).toEqual(["hall"]);
  });

  test("leaves apart what may not be published or is private", () => {
    const { events } = run({
      sources: [source("low"), source("high"), source("secret", { publishable: false })],
      events: [event("low-1"), event("high-1", { visibility: "private" }), event("secret-1")],
    });
    expect(events.map(({ sourceEventIds }) => sourceEventIds)).toEqual([
      ["high-1"],
      ["low-1"],
      ["secret-1"],
    ]);
  });
});

describe("rules", () => {
  test("are applied before events are compared, and report what they drop", () => {
    const { events, dropped, failures } = run({
      events: [
        event("low-1", { title: "City library: Reading" }),
        event("high-1", { title: "Reading" }),
        event("low-2", { title: "Internal" }),
      ],
      ruleSet: {
        ...similar,
        filter: [{ name: "Internal", when: { title: { equals: "internal" } }, action: "drop" }],
        transform: [
          {
            name: "Prefix",
            when: { source: { equals: "low" } },
            set: { title: { replace: "^City library: ", with: "" } },
          },
        ],
        organiser: [{ name: "Gone", when: { source: { equals: "low" } }, unit: "gone" }],
      },
    });

    expect(events.map(({ sourceEventIds }) => sourceEventIds)).toEqual([["high-1", "low-1"]]);
    expect(dropped).toMatchObject([{ sourceEventId: "low-2", rule: { name: "Internal" } }]);
    expect(failures).toMatchObject([{ sourceEventId: "low-1", code: "unknown-unit" }]);
  });

  test("need the source of every event", () => {
    expect(() => run({ events: [event("unknown-1")] })).toThrow("source");
  });
});

describe("series", () => {
  const weekly = { rules: ["FREQ=WEEKLY;COUNT=3"], additional: [], excluded: [] };
  // 18:00 in Berlin on 1, 8 and 15 March
  const first = "2027-03-01T17:00:00Z";
  const second = "2027-03-08T17:00:00Z";
  const third = "2027-03-15T17:00:00Z";
  const moved = "2027-03-09T17:00:00Z";
  const series = (id: string, changes: Partial<SourceEvent> = {}) =>
    event(id, { time: at(first), recurrence: weekly, ...changes });
  const change = (id: string, uid: string, changes: Partial<SourceEvent> = {}) =>
    event(id, { uid, recurrenceId: second, time: at(moved), ...changes });

  test("are merged with their changed occurrences", () => {
    const { events, possibleDuplicates } = run({
      events: [
        series("high-1"),
        change("high-2", "high-1", { title: "Concert (moved)" }),
        series("low-1"),
        change("low-2", "low-1", { location: "Garden" }),
      ],
    });
    expect(events).toMatchObject([
      {
        sourceEventIds: ["high-1", "low-1"],
        recurrence: weekly,
        changes: [
          {
            recurrenceId: second,
            sourceEventIds: ["high-2", "low-2"],
            title: "Concert (moved)",
            location: "Garden",
            time: at(moved),
          },
        ],
      },
    ]);
    expect(possibleDuplicates).toEqual([]);
  });

  test("are the same whether a date is excluded, cancelled or replaced", () => {
    const withoutSecond = { ...weekly, excluded: [second] };
    const { events } = run({
      sources: [source("high", { priority: 1 }), source("low"), source("other")],
      events: [
        series("high-1", { recurrence: withoutSecond }),
        series("low-1"),
        change("low-2", "low-1", { status: "cancelled", time: at(second) }),
        series("other-1", { recurrence: { rules: [], additional: [third], excluded: [] } }),
      ],
    });
    expect(events).toHaveLength(1);
    // The cancelled occurrence belongs to the event, although the series already leaves it out.
    expect(events[0]?.sourceEventIds).toEqual(["high-1", "low-1", "other-1", "low-2"]);
    expect(events[0]?.recurrence).toEqual(withoutSecond);
  });

  test("with a moved occurrence go to review with one that has it at the old time", () => {
    const { events, possibleDuplicates } = run({
      events: [series("high-1"), change("high-2", "high-1"), series("low-1")],
    });
    expect(events).toHaveLength(2);
    expect(possibleDuplicates).toMatchObject([
      { firstId: "high-1", secondId: "low-1", reason: "dates" },
    ]);
  });

  test("go to review with a single event on one of their dates", () => {
    const { possibleDuplicates } = run({
      events: [series("high-1"), event("low-1", { time: at(third) })],
    });
    expect(possibleDuplicates).toMatchObject([{ reason: "dates" }]);
  });

  test("keep their dates if an editor joins them with a more important single event", () => {
    const { events } = run({
      events: [event("high-1", { time: at(third), title: "Jazz" }), series("low-1")],
      decisions: [
        {
          firstId: "high-1",
          secondId: "low-1",
          verdict: "same",
          decidedAt: "2027-01-01T00:00:00Z",
        },
      ],
    });
    expect(events).toMatchObject([{ title: "Jazz", recurrence: weekly, time: at(first) }]);
  });

  const dropMoved: RuleSet = {
    version: 1,
    filter: [{ name: "Drop", when: { title: { equals: "drop" } }, action: "drop" }],
  };

  test("do not show an occurrence that a rule dropped", () => {
    const { events } = run({
      events: [series("high-1"), change("high-2", "high-1", { title: "Drop" })],
      ruleSet: dropMoved,
    });
    expect(events).toMatchObject([{ recurrence: { ...weekly, excluded: [second] }, changes: [] }]);
  });

  test("that were dropped or are missing leave their changed occurrences on their own", () => {
    const { events } = run({
      events: [
        series("high-1", { title: "Drop" }),
        change("high-2", "high-1"),
        change("low-2", "missing"),
      ],
      ruleSet: dropMoved,
    });
    expect(events.map(({ sourceEventIds }) => sourceEventIds)).toEqual([["high-2"], ["low-2"]]);
  });

  test("without a date in the window are still compared by their start", () => {
    const old = { time: at("2020-03-02T17:00:00Z") };
    expect(run({ events: [series("high-1", old), series("low-1", old)] }).events).toHaveLength(1);
  });
});

test("the order of sources and events changes nothing", () => {
  const sources = ["a", "b", "c", "d"].map((slug, index) => source(slug, { priority: index % 2 }));
  const titles = ["Concert", "concert", "Concert 1", "Concerts", "Concerto"];
  const events = sources.flatMap(({ slug }, index) =>
    titles.map((title, number) =>
      event(`${slug}-${number}`, {
        title: titles[(number + index) % titles.length]!,
        location: title,
        time: at(`2027-03-0${1 + (number % 2)}T17:00:00Z`),
      }),
    ),
  );
  const expected = run({ sources, events });
  expect(expected.events.length).toBeLessThan(events.length);

  void fc.assert(
    fc.property(
      fc.shuffledSubarray(sources, { minLength: sources.length }),
      fc.shuffledSubarray(events, { minLength: events.length }),
      (shuffledSources, shuffledEvents) => {
        const result = run({ sources: shuffledSources, events: shuffledEvents });
        expect(result.events).toEqual(expected.events);
        expect(result.possibleDuplicates).toEqual(expected.possibleDuplicates);
      },
    ),
  );
});
