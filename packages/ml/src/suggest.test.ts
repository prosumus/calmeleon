import { expect, test } from "vitest";

import {
  distinctExamples,
  type Example,
  isGoodEnough,
  measure,
  type PastDecision,
  suggestLabels,
} from "./suggest.ts";

/** A vector of length 1 whose similarity to `towards(1)` is the given number. */
const towards = (similarity: number) =>
  Float32Array.of(similarity, Math.sqrt(1 - similarity * similarity));
const target = towards(1);

let count = 0;
const example = (similarity: number, label: string | string[], changes: Partial<Example> = {}) => {
  const id = `e${++count}`;
  return {
    eventId: id,
    textHash: id,
    vector: towards(similarity),
    labels: [label].flat(),
    isConfirmed: false,
    ...changes,
  };
};
const labels = (examples: Example[]) => suggestLabels(target, examples).map(({ label }) => label);

test("the label of the most similar events wins", () => {
  const [near, far] = [example(0.95, "music"), example(0.9, "sport")];
  const suggestions = suggestLabels(target, [far, near, example(0.94, "music")]);

  expect(suggestions).toMatchObject([{ label: "music", basedOn: [near.eventId, "e3"] }]);
  expect(suggestions[0]!.score).toBeGreaterThan(0.9);
});

test("nothing is suggested without similar events, or if they do not agree", () => {
  expect(labels([])).toEqual([]);
  expect(labels([example(0.8, "music")])).toEqual([]);
  expect(labels([example(0.9, "a"), example(0.9, "b"), example(0.9, "c")])).toEqual([]);
});

test("up to three labels are suggested, the best first", () => {
  const all = ["a", "b", "c", "d"];
  expect(labels([example(0.95, all), example(0.95, ["b", "c"]), example(0.95, "c")])).toEqual([
    "c",
    "b",
    "a",
  ]);
  // A label that only few similar events have is left out.
  expect(
    labels([...Array.from({ length: 5 }, () => example(0.95, "a")), example(0.95, "b")]),
  ).toEqual(["a"]);
});

test("what people decided weighs more than what rules did", () => {
  const byRules = [example(0.95, "sport"), example(0.95, "sport")];
  expect(labels([...byRules, example(0.95, "music")])[0]).toBe("sport");
  expect(labels([...byRules, example(0.95, "music", { isConfirmed: true })])[0]).toBe("music");
});

test("only the ten most similar events count", () => {
  const close = Array.from({ length: 10 }, () => example(0.96, "music"));
  const many = Array.from({ length: 50 }, () => example(0.955, "sport"));
  expect(suggestLabels(target, [...many, ...close])).toMatchObject([{ label: "music", score: 1 }]);
});

test("many dates of one course count as one example, as the one a person confirmed", () => {
  const dates = Array.from({ length: 5 }, () => example(0.95, ["a", "b"], { textHash: "yoga" }));
  const confirmed = example(0.95, ["b", "a"], { textHash: "yoga", isConfirmed: true });

  expect(distinctExamples([...dates, confirmed])).toEqual([confirmed]);
  expect(distinctExamples([confirmed, ...dates])).toEqual([confirmed]);
  expect(distinctExamples([...dates, example(0.95, "c", { textHash: "yoga" })])).toHaveLength(2);
});

test("decisions are held back when the quality is measured", () => {
  const decision = (textHash: string, chosen: string[], refused: string[] = []): PastDecision => ({
    textHash,
    vector: target,
    chosen,
    refused,
  });
  const examples = [
    example(1, "sport", { textHash: "own" }), // Would give the answer away.
    example(0.95, "music"),
  ];
  const check = (...decisions: PastDecision[]) => {
    const steps = measure(decisions, examples);
    for (;;) {
      const step = steps.next();
      if (step.done) return step.value;
    }
  };

  expect(check(decision("own", ["music"]))).toEqual({ checked: 1, right: 1 });
  expect(check(decision("own", ["sport"]))).toEqual({ checked: 1, right: 0 });
  // A refusal says that this suggestion was wrong, and nothing about another one.
  expect(check(decision("own", [], ["music"]))).toEqual({ checked: 1, right: 0 });
  expect(check(decision("own", [], ["art"]))).toEqual({ checked: 0, right: 0 });
  // Each text counts once, with what was chosen.
  expect(
    check(decision("own", [], ["music"]), decision("own", ["music"]), decision("own", ["art"])),
  ).toEqual({ checked: 1, right: 1 });
  expect(check({ ...decision("x", ["music"]), vector: towards(0) })).toEqual({
    checked: 0,
    right: 0,
  });
});

test.each([
  [200, 180, true],
  [200, 179, false],
  [199, 199, false],
  [0, 0, false],
])("%i checked and %i right: good enough is %s", (checked, right, expected) => {
  const limit = { requiredDecisions: 200, requiredPrecision: 0.9 };
  expect(isGoodEnough({ checked, right }, limit)).toBe(expected);
  expect(
    isGoodEnough({ checked: 0, right: 0 }, { requiredDecisions: 0, requiredPrecision: 0 }),
  ).toBe(false);
});
