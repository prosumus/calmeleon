import { describe, expect, test } from "vitest";

import { compilePattern, MAX_REPLACED_LENGTH } from "./pattern.ts";

const ignoreCase = { ignoreCase: true };

test("finds a pattern anywhere, with or without regard to case", () => {
  expect(compilePattern("ÜBUNG|kurs", ignoreCase).test("Die Übung")).toBe(true);
  expect(compilePattern("^Übung", ignoreCase).test("Die Übung")).toBe(false);
  expect(compilePattern("übung", { ignoreCase: false }).test("Die Übung")).toBe(false);
});

test("replaces every occurrence and fills in groups", () => {
  const pattern = compilePattern("(\\d+)\\. Mai", ignoreCase);
  expect(pattern.replace("1. Mai und 2. mai", "$1.5.")).toBe("1.5. und 2.5.");
  expect(pattern.replace("Juni", "x")).toBe("Juni");
});

test("refuses texts and results that are too long", () => {
  const pattern = compilePattern("a", ignoreCase);
  const longest = "a".repeat(MAX_REPLACED_LENGTH);
  expect(pattern.replace(longest, "b")).toBe("b".repeat(MAX_REPLACED_LENGTH));
  expect(pattern.replace(longest, "bb")).toBeNull();
  expect(pattern.replace(`${longest}a`, "")).toBeNull();
});

test.each(["(", "(a)\\1", "a(?=b)", "(?<=a)b", "((a{100}){10}){10}"])("refuses %s", (source) => {
  expect(() => compilePattern(source, ignoreCase)).toThrow(/error parsing regexp/);
});

describe("hostile patterns", () => {
  // Each takes far longer than a test may with a backtracking engine. Linear time means that
  // twenty times the text takes about twenty times as long, not four hundred times.
  test.each(["(a+)+$", "(a|aa)+$", "(a|a?)+$", "(.*a){20}$", "^(([a-z])+.)+[A-Z]([a-z])+$"])(
    "%s runs in linear time",
    (source) => {
      const pattern = compilePattern(source, ignoreCase);
      const milliseconds = (length: number) => {
        const text = `${"a".repeat(length)}!`;
        const start = Date.now();
        pattern.test(text);
        return Date.now() - start;
      };
      milliseconds(5_000); // Warm up
      const short = Math.max(milliseconds(5_000), 5);
      expect(milliseconds(100_000)).toBeLessThan(short * 100);
    },
  );
});
