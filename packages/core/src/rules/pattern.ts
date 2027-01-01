import { RE2JS } from "re2js";

/** Text longer than this is not replaced, so that rules cannot blow up an event. */
export const MAX_REPLACED_LENGTH = 100_000;

/**
 * A regular expression in RE2 syntax. It runs in linear time, also on hostile input. Never use
 * `RegExp` for a pattern that comes from a rule.
 */
export interface Pattern {
  /** Whether the pattern occurs anywhere in the text. */
  test(text: string): boolean;
  /**
   * Replaces every occurrence. `$1` in the replacement stands for the first group. Returns
   * `null` if the text or the result is longer than `MAX_REPLACED_LENGTH`.
   */
  replace(text: string, replacement: string): string | null;
}

/** Throws an `Error` that explains what is wrong with the pattern. */
export function compilePattern(source: string, { ignoreCase }: { ignoreCase: boolean }): Pattern {
  const regex = RE2JS.compile(source, ignoreCase ? RE2JS.CASE_INSENSITIVE : 0);
  return {
    test: (text) => regex.matcher(text).find(),
    replace(text, replacement) {
      if (text.length > MAX_REPLACED_LENGTH) return null;
      const result = regex.matcher(text).replaceAll(replacement);
      return result.length > MAX_REPLACED_LENGTH ? null : result;
    },
  };
}
