import type { EventDate } from "../events/source-event.ts";
import type { DuplicateRule } from "../rules/rule-set.ts";
import { canReach, similarity, type ComparableText } from "./similarity.ts";

/** An event, or a series as a whole, in the form in which duplicates are looked for. */
export interface Candidate {
  /** ID of its source event. */
  id: string;
  /**
   * Orders candidates by what the sources say. Unlike the ID it does not depend on which source
   * was imported first.
   */
  key: string;
  /** `slug` of its source. */
  source: string;
  /** Who may see the event. Only events with the same audience are compared. */
  audience: string;
  uid: string;
  title: ComparableText | null;
  location: ComparableText | null;
  /** ID of its building or a part of it. `null` if the place is unknown or only a town. */
  venueId: string | null;
  /** All its starts, sorted and without repetitions. */
  dates: readonly EventDate[];
}

/** Why two events that may be the same were not merged. */
export type PossibleDuplicateReason =
  /** A rule asks for a review. */
  | "rule"
  /** A rule would merge them, but their titles differ in a number or level. */
  | "numbers"
  /** A rule would merge them, but they share only some of their dates. */
  | "dates"
  /** A rule would merge them, but one does not fit all others merged with the other. */
  | "group"
  /** No rule fits, but the language model finds that their texts mean the same. */
  | "meaning";

export type Comparison = {
  /** Name of the rule that applied. */
  rule: string;
  /** Of the titles, from 0 to 1. */
  similarity: number;
} & (
  | { verdict: "merge" | "distinct" }
  | { verdict: "review"; reason: Exclude<PossibleDuplicateReason, "group" | "meaning"> }
);

/**
 * Compares two candidates that have at least one start in common. The first rule that fits gives
 * the verdict; `null` means that none does.
 */
export function compareCandidates(
  a: Candidate,
  b: Candidate,
  rules: readonly DuplicateRule[],
): Comparison | null {
  const rule = rules.find(({ require }) => fits(a, b, require));
  if (!rule) return null;
  const result = {
    rule: rule.name,
    similarity: a.title && b.title ? similarity(a.title, b.title) : 0,
  };
  if (rule.verdict !== "merge") {
    return rule.verdict === "review"
      ? { ...result, verdict: "review", reason: "rule" }
      : { ...result, verdict: "distinct" };
  }
  // Whatever the rules say, courses A1 and B1 in the same room must not become one.
  if (!sameNumbers(a.title, b.title)) return { ...result, verdict: "review", reason: "numbers" };
  if (!sameDates(a.dates, b.dates)) return { ...result, verdict: "review", reason: "dates" };
  return { ...result, verdict: "merge" };
}

function fits(a: Candidate, b: Candidate, require: DuplicateRule["require"]): boolean {
  // `start` needs no check: only candidates with a common start are compared.
  const { uid, title, location, place } = require;
  return (
    (uid === undefined || a.uid === b.uid) &&
    (title === undefined || textFits(a.title, b.title, title)) &&
    (location === undefined || textFits(a.location, b.location, location)) &&
    (place === undefined || (a.venueId !== null && a.venueId === b.venueId))
  );
}

function textFits(
  a: ComparableText | null,
  b: ComparableText | null,
  wanted: NonNullable<DuplicateRule["require"]["title"]>,
): boolean {
  if (!a || !b) return false;
  if (wanted === "equal") return a.folded === b.folded;
  return (
    (wanted.numbers === undefined || sameNumbers(a, b)) &&
    canReach(a, b, wanted.similarity) &&
    similarity(a, b) >= wanted.similarity
  );
}

const sameNumbers = (a: ComparableText | null, b: ComparableText | null) =>
  (a?.numbers ?? "") === (b?.numbers ?? "");

const sameDates = (a: readonly EventDate[], b: readonly EventDate[]) =>
  a.length === b.length && a.every((date, index) => date === b[index]);
