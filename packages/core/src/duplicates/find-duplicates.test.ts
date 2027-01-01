import * as fc from "fast-check";
import { describe, expect, test } from "vitest";

import type { DuplicateRule } from "../rules/rule-set.ts";
import type { Candidate } from "./compare.ts";
import { findDuplicates, type Decision, type SimilarPair } from "./find-duplicates.ts";
import { comparableText } from "./similarity.ts";

const sameUid: DuplicateRule = {
  name: "Same UID and start",
  require: { uid: "equal", start: "equal" },
  verdict: "merge",
};
const sameTitle: DuplicateRule = {
  name: "Similar title",
  require: { start: "equal", title: { similarity: 0.9, numbers: "equal" } },
  verdict: "merge",
};
const review: DuplicateRule = {
  name: "Somewhat similar title",
  require: { start: "equal", title: { similarity: 0.6 } },
  verdict: "review",
};
const rules = [sameUid, sameTitle, review];

interface Changes {
  title?: string | null;
  location?: string | null;
  source?: string;
  uid?: string;
  audience?: string;
  dates?: readonly string[];
}
/** A candidate that is alone in its source. */
const event = (id: string, { title = "Concert", location = null, ...changes }: Changes = {}) => {
  const source = changes.source ?? `source-${id}`;
  return {
    id,
    key: `${source} ${id}`,
    source,
    audience: "public",
    uid: id,
    dates: ["2027-03-01"],
    title: comparableText(title),
    location: comparableText(location),
    venueId: null,
    ...changes,
  } satisfies Candidate;
};

const decide = (
  firstId: string,
  verdict: Decision["verdict"],
  secondId: string,
  day = 1,
): Decision => ({ firstId, secondId, verdict, decidedAt: `2027-01-0${day}T00:00:00Z` });

function find(
  events: Candidate[],
  ruleList = rules,
  decisions: Decision[] = [],
  similar: SimilarPair[] = [],
) {
  const { groups, possible } = findDuplicates(events, ruleList, decisions, similar);
  return { groups: groups.map((group) => group.map(({ id }) => id).join("")), possible };
}

describe("the rules", () => {
  test("merge, leave for review or keep apart; the first that fits counts", () => {
    const a = event("a", { uid: "1", title: "Summer concert" });
    const b = event("b", { uid: "1", title: "Something else" });
    const c = event("c", { title: "Summer concert!" });

    expect(find([a, b], [sameUid]).groups).toEqual(["ab"]);
    expect(find([a, c], [sameTitle]).groups).toEqual(["ac"]);
    expect(find([a, c], [{ ...review, name: "First" }, sameTitle])).toEqual({
      groups: ["a", "c"],
      possible: [{ firstId: "a", secondId: "c", reason: "rule", rule: "First", similarity: 1 }],
    });
    expect(find([a, c], [{ ...sameTitle, verdict: "distinct" }, sameTitle])).toEqual({
      groups: ["a", "c"],
      possible: [],
    });
    expect(find([a, c], [])).toEqual({ groups: ["a", "c"], possible: [] });
  });

  test("apply only to events of different sources that share a start", () => {
    const a = event("a");
    expect(find([a, event("b", { source: a.source })]).groups).toEqual(["a", "b"]);
    expect(find([a, event("b", { dates: ["2027-03-02"] })])).toEqual({
      groups: ["a", "b"],
      possible: [],
    });
  });

  test("can ask for the same place, which an unknown one never is", () => {
    const rule = { name: "Same place", require: { place: "equal" }, verdict: "merge" } as const;
    const at = (id: string, venueId: string | null) => ({ ...event(id), venueId });
    const groups = (first: string | null, second: string | null) =>
      findDuplicates([at("a", first), at("b", second)], [rule], []).groups.length;
    expect(groups("hall", "hall")).toBe(1);
    expect(groups("hall", "school")).toBe(2);
    expect(groups(null, null)).toBe(2);
  });

  test("never apply to events that different people may see", () => {
    expect(find([event("a"), event("b", { audience: "private" })])).toEqual({
      groups: ["a", "b"],
      possible: [],
    });
  });

  test("ask for a place only where both have one", () => {
    const samePlace: DuplicateRule = {
      name: "Same place",
      require: { location: "equal" },
      verdict: "merge",
    };
    const hall = event("a", { location: "Town  Hall" });
    expect(find([hall, event("b", { location: "town hall" })], [samePlace]).groups).toEqual(["ab"]);
    expect(find([event("a"), event("b")], [samePlace]).groups).toEqual(["a", "b"]);
  });
});

describe("titles that differ in a number or level", () => {
  const room = { location: "Room 1" };
  const samePlace: DuplicateRule = {
    name: "Same place",
    require: { start: "equal", location: { similarity: 0.9 } },
    verdict: "merge",
  };

  test.each([
    ["Deutschkurs A1", "Deutschkurs B1"],
    ["Deutschkurs I", "Deutschkurs II"],
    ["Deutschkurs", "Deutschkurs 2"],
  ])("are never merged automatically: %s and %s", (first, second) => {
    const events = [
      event("a", { ...room, uid: "1", title: first }),
      event("b", { ...room, uid: "1", title: second }),
    ];
    for (const rule of [samePlace, sameUid]) {
      expect(find(events, [rule])).toMatchObject({
        groups: ["a", "b"],
        possible: [{ reason: "numbers", rule: rule.name }],
      });
    }
  });

  test("are merged if an editor says so", () => {
    const events = [event("a", { title: "Kurs A1" }), event("b", { title: "Kurs B1" })];
    expect(find(events, rules, [decide("b", "same", "a")])).toEqual({
      groups: ["ab"],
      possible: [],
    });
  });
});

describe("series", () => {
  const weekly = ["2027-03-01", "2027-03-08", "2027-03-15"];

  test("with the same dates are merged", () => {
    expect(find([event("a", { dates: weekly }), event("b", { dates: weekly })]).groups).toEqual([
      "ab",
    ]);
  });

  test.each([["2027-03-08"], ["2027-03-08", "2027-03-15"]])(
    "that share only some dates with another event go to review",
    (...dates) => {
      expect(find([event("a", { dates: weekly }), event("b", { dates })])).toMatchObject({
        groups: ["a", "b"],
        possible: [{ firstId: "a", secondId: "b", reason: "dates", rule: "Similar title" }],
      });
    },
  );
});

describe("chains", () => {
  // a and b are similar, b and c are similar, a and c are not.
  const chain = [
    event("a", { title: "Open air concert in the park" }),
    event("b", { title: "Open air concert in the parks q" }),
    event("c", { title: "Open air concerts in the parks qrs" }),
  ];

  test("do not merge what does not resemble each other", () => {
    expect(find(chain, [{ ...sameTitle, require: { title: { similarity: 0.94 } } }])).toMatchObject(
      {
        groups: ["ab", "c"],
        possible: [{ firstId: "b", secondId: "c", reason: "group" }],
      },
    );
  });

  test("end at a pair that a rule keeps apart", () => {
    const apart: DuplicateRule = {
      name: "Same place twice",
      require: { location: "equal" },
      verdict: "distinct",
    };
    const events = [event("a", { location: "Hall" }), event("b"), event("c", { location: "Hall" })];
    expect(find(events, [apart, sameTitle]).groups).toEqual(["ab", "c"]);
  });
});

describe("decisions of editors", () => {
  test("keep apart what rules would merge, and end the review", () => {
    const events = [event("a"), event("b")];
    expect(find(events, rules, [decide("a", "different", "b")])).toEqual({
      groups: ["a", "b"],
      possible: [],
    });
  });

  test("merge events without anything in common, also from one source", () => {
    const events = [
      event("a", { source: "one", title: "Chess" }),
      event("b", { source: "one", title: "Yoga", dates: ["2027-04-01"] }),
    ];
    expect(find(events, rules, [decide("a", "same", "b")]).groups).toEqual(["ab"]);
  });

  test("keep the automatic duplicates of the events they join", () => {
    // c is the same event under another name; a and b are found by the rules.
    const events = [event("a"), event("b"), event("c", { title: "Jazz in town" })];
    expect(find(events, rules, [decide("a", "same", "c")]).groups).toEqual(["abc"]);
    expect(find(events, rules, [decide("b", "same", "c")]).groups).toEqual(["abc"]);
  });

  test("do not bring a second event of one source into the group by way of a rule", () => {
    const events = [
      event("a"),
      event("b", { source: "two" }),
      event("c", { source: "two", title: "Jazz in town" }),
    ];
    expect(find(events, rules, [decide("a", "same", "c")])).toMatchObject({
      groups: ["ac", "b"],
      possible: [{ firstId: "a", secondId: "b", reason: "group" }],
    });
  });

  test("the newer one counts if two contradict each other", () => {
    const events = [event("a"), event("b"), event("c")];
    const decisions = [
      decide("a", "different", "c", 1),
      decide("a", "same", "b", 2),
      decide("b", "same", "c", 3),
    ];
    expect(find(events, [], decisions).groups).toEqual(["a", "bc"]);
  });

  test("never mix events that different people may see", () => {
    const events = [event("a"), event("b", { audience: "private" })];
    expect(find(events, rules, [decide("a", "same", "b")]).groups).toEqual(["a", "b"]);
  });

  test("about events that are gone do nothing", () => {
    expect(find([event("a")], rules, [decide("a", "same", "gone")]).groups).toEqual(["a"]);
  });
});

test("one pair stands for two groups under review", () => {
  const events = [
    event("a"),
    event("b"),
    event("c", { title: "Concerts x" }),
    event("d", { title: "Concerts x" }),
  ];
  expect(find(events)).toMatchObject({
    groups: ["ab", "cd"],
    possible: [{ firstId: "a", secondId: "c", reason: "rule" }],
  });
});

test("the order of events and decisions changes nothing", () => {
  const ids = ["a", "b", "c", "d", "e", "f", "g"];
  const anyEvent = (id: string) =>
    fc
      .record({
        title: fc.constantFrom("Concert", "Concert 1", "Concerts", "Concerts x", "Conc", null),
        source: fc.constantFrom("one", "two", "three", "four"),
        uid: fc.constantFrom("1", "2", "3"),
        dates: fc.constantFrom(["2027-03-01"], ["2027-03-08"], ["2027-03-01", "2027-03-08"]),
      })
      .map((changes) => event(id, changes));
  const anyDecision = fc
    .record({
      pair: fc.subarray(ids, { minLength: 2, maxLength: 2 }),
      verdict: fc.constantFrom("same" as const, "different" as const),
      day: fc.integer({ min: 1, max: 9 }),
    })
    .map(({ pair: [first = "", second = ""], verdict, day }) =>
      decide(first, verdict, second, day),
    );
  const input = fc
    .tuple(
      fc.tuple(...ids.map(anyEvent)),
      fc.uniqueArray(anyDecision, {
        maxLength: 4,
        selector: ({ firstId, secondId }) => firstId + secondId,
      }),
    )
    .chain(([events, decisions]) =>
      fc.record({
        events: fc.constant(events),
        decisions: fc.constant(decisions),
        shuffledEvents: fc.shuffledSubarray(events, { minLength: events.length }),
        shuffledDecisions: fc.shuffledSubarray(decisions, { minLength: decisions.length }),
      }),
    );

  void fc.assert(
    fc.property(input, ({ events, decisions, shuffledEvents, shuffledDecisions }) => {
      const result = findDuplicates(events, rules, decisions);
      expect(findDuplicates(shuffledEvents, rules, shuffledDecisions)).toEqual(result);

      // Everyone is in one group, and without decisions a group has one event per source.
      expect(
        result.groups
          .flat()
          .map(({ id }) => id)
          .toSorted(),
      ).toEqual(ids);
      for (const group of findDuplicates(events, rules, []).groups) {
        expect(new Set(group.map(({ source }) => source)).size).toBe(group.length);
        expect(new Set(group.map(({ title }) => title?.numbers ?? "")).size).toBe(1);
      }
    }),
    { numRuns: 500 },
  );
});

describe("what the language model finds similar", () => {
  const similar = [{ firstId: "b", secondId: "a" }];
  const german = event("a", { title: "Weihnachtskonzert" });
  const english = event("b", { title: "Christmas concert" });
  const findSimilar = (events: Candidate[], ruleList = rules, decisions: Decision[] = []) =>
    find(events, ruleList, decisions, similar);

  test("goes to review where no rule fits, and is never merged", () => {
    expect(findSimilar([german, english])).toEqual({
      groups: ["a", "b"],
      possible: [
        {
          firstId: "a",
          secondId: "b",
          reason: "meaning",
          rule: "",
          similarity: 0.53,
        },
      ],
    });
    expect(findSimilar([german, english], []).possible).toHaveLength(1);
  });

  test("changes nothing where a rule fits", () => {
    const keepApart: DuplicateRule = { ...review, name: "Apart", verdict: "distinct" };
    const a = event("a", { title: "Summer concert" });
    const b = event("b", { title: "Summer concerts in May" });
    expect(findSimilar([a, b]).possible).toMatchObject([{ reason: "rule" }]);
    expect(findSimilar([a, b], [keepApart]).possible).toEqual([]);
    expect(findSimilar([a, event("b", { title: "Summer concert" })])).toEqual({
      groups: ["ab"],
      possible: [],
    });
  });

  test("changes nothing where an editor has decided", () => {
    for (const verdict of ["same", "different"] as const) {
      const decision = decide("a", verdict, "b");
      expect(findSimilar([german, english], rules, [decision]).possible).toEqual([]);
    }
    // Nor for what was merged with one of the two.
    const copy = event("c", { title: "Weihnachtskonzert" });
    const decision = decide("c", "different", "b");
    expect(findSimilar([german, english, copy], rules, [decision])).toEqual({
      groups: ["ac", "b"],
      possible: [],
    });
  });

  test("leaves out levels that differ, but not a number that one title lacks", () => {
    const a = event("a", { title: "Deutschkurs A1" });
    const course = (title: string) => findSimilar([a, event("b", { title })], []).possible;
    expect(course("Deutschkurs B1")).toEqual([]);
    expect(course("Deutsch für Anfänger")).toHaveLength(1);
    expect(course("German course A1")).toHaveLength(1);
  });

  test.each<[string, Changes]>([
    ["of one source", { source: "source-a" }],
    ["that different people may see", { audience: "private" }],
    ["without a common start", { dates: ["2027-03-02"] }],
  ])("leaves out events %s", (_, changes) => {
    const other = event("b", { title: "Christmas concert", ...changes });
    expect(findSimilar([german, other]).possible).toEqual([]);
  });

  test("leaves out events that are gone", () => {
    expect(findSimilar([german]).possible).toEqual([]);
  });
});
