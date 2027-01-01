import * as fc from "fast-check";
import * as fuzzball from "fuzzball";
import { describe, expect, test } from "vitest";

import { canReach, comparableText, similarity } from "./similarity.ts";

const text = (value: string) => comparableText(value)!;
const compare = (a: string, b: string) => similarity(text(a), text(b));

describe("similarity", () => {
  test("ignores case, punctuation and the order of words", () => {
    expect(compare("Frühlings-Konzert: Chor", "chor  frühlings konzert")).toBe(1);
  });

  test("counts umlauts as letters", () => {
    expect(compare("Übung", "bung")).toBeLessThan(1);
    expect(compare("ÜBUNG", "u\u0308bung")).toBe(1);
  });

  test("is high for titles that differ in one letter", () => {
    expect(compare("Deutschkurs A1", "Deutschkurs B1")).toBe(0.93);
  });

  test("is 0 if nothing is left to compare", () => {
    expect(compare("!!!", "!!!")).toBe(0);
  });

  test("gives the same as token_sort_ratio", () => {
    const words = fc.array(fc.constantFrom("Chor", "chor", "Probe", "für", "Kinder", "A1", "-"));
    void fc.assert(
      fc.property(words, words, (a, b) => {
        fc.pre(/\w/.test(a.join("")) && /\w/.test(b.join("")));
        const expected = fuzzball.token_sort_ratio(a.join(" "), b.join(" "), {
          force_ascii: false,
        });
        expect(compare(a.join(" "), b.join(" "))).toBe(expected / 100);
      }),
    );
  });

  test("compares very long texts quickly", { timeout: 2_000 }, () => {
    expect(compare("a b ".repeat(50_000), "b c ".repeat(50_000))).toBeLessThan(1);
  });

  test("is never reached if the quick check rules it out", () => {
    const similar = fc.double({ min: 0.01, max: 1, noNaN: true });
    void fc.assert(
      fc.property(fc.string(), fc.string(), similar, (a, b, wanted) => {
        const [x, y] = [text(a), text(b)];
        if (similarity(x, y) >= wanted) expect(canReach(x, y, wanted)).toBe(true);
      }),
    );
  });
});

test.each([
  ["Deutschkurs A1", "a1"],
  ["Kurs 2, Teil II (ab 18:30)", "18 2 30 ii"],
  ["Anfänger", ""],
  ["Viola und Mixtur", ""],
])("finds the numbers and levels in %s", (title, numbers) => {
  expect(text(title).numbers).toBe(numbers);
});

test("a missing text stays missing", () => {
  expect(comparableText(null)).toBeNull();
});
