import * as fuzzball from "fuzzball";

/** Longer texts are compared only up to here, because the time grows with the square. */
const MAX_LENGTH = 500;

/** A text in the forms that comparisons need, so that they are made only once per event. */
export interface ComparableText {
  /** For `equal`: without differences in case and spaces. */
  folded: string;
  /** What `token_sort_ratio` of fuzzball compares: sorted words without punctuation. */
  words: string;
  /** How often each character occurs in `words`. Some characters share a place. */
  characters: Uint16Array;
  /** Words that hold a digit or are a Roman numeral, sorted. */
  numbers: string;
}

/** `null` stays `null`: a missing text is not equal or similar to anything. */
export function comparableText(text: string | null): ComparableText | null {
  if (text === null) return null;
  const folded = text.normalize("NFC").toLowerCase().replace(/\s+/gu, " ").trim();
  const words = fuzzball.process_and_sort(
    fuzzball.full_process(folded.slice(0, MAX_LENGTH), { force_ascii: false }),
  );
  return {
    folded,
    words,
    characters: countCharacters(words),
    numbers: numberWords(folded).join(" "),
  };
}

/** "Deutschkurs A1, Teil II" gives `a1` and `ii`. */
function numberWords(folded: string): string[] {
  const words = folded.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  return words.filter((word) => /\p{N}/u.test(word) || /^[ivx]+$/.test(word)).toSorted();
}

/** How similar two texts are, from 0 to 1. */
export function similarity(a: ComparableText, b: ComparableText): number {
  if (a.words === "" || b.words === "") return 0;
  return fuzzball.ratio(a.words, b.words, { full_process: false }) / 100;
}

const PLACES = 32;

function countCharacters(text: string): Uint16Array {
  const counts = new Uint16Array(PLACES);
  for (let at = 0; at < text.length; at++) counts[text.charCodeAt(at) % PLACES]!++;
  return counts;
}

/**
 * Tells quickly whether two texts can reach a similarity at all. This is an upper limit: texts
 * cannot have more in common than the characters they share. Many events can start at the same
 * time, and this spares nearly all of the slow comparisons between them.
 */
export function canReach(a: ComparableText, b: ComparableText, wanted: number): boolean {
  let shared = 0;
  for (let place = 0; place < PLACES; place++) {
    shared += Math.min(a.characters[place]!, b.characters[place]!);
  }
  // fuzzball rounds to whole hundredths.
  return (2 * shared) / (a.words.length + b.words.length) >= wanted - 0.005;
}
