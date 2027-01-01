/** An event whose labels are known: its unit, or its categories. */
export interface Example {
  eventId: string;
  /** Events with the same hash have the same text. */
  textHash: string;
  vector: Float32Array;
  /** At least one. */
  labels: readonly string[];
  /** Whether a person chose the labels and not a rule or the source. */
  isConfirmed: boolean;
}

export interface Ranked {
  label: string;
  /** Share of the similar events that have it, weighted by similarity. From 0 to 1. */
  score: number;
  /** IDs of these events, the most similar first. */
  basedOn: string[];
}

/** How many similar events decide together. */
const NEIGHBOURS = 10;
/**
 * The model calls nothing really different: even unrelated texts reach 0.8. Only the distance to
 * the most similar event says something, and this is the distance at which an event counts a third.
 */
const SHARPNESS = 0.02;
const MIN_SIMILARITY = 0.84;
/** What a person decided counts as much as this many events that rules assigned. */
const CONFIRMED_WEIGHT = 3;
const MAX_SUGGESTIONS = 3;
const MIN_FIRST = 0.5;
const MIN_FURTHER = 0.2;
const MAX_BASED_ON = 3;

/**
 * Brings examples with the same text and labels down to one. A course with fifty single dates
 * would otherwise outvote everything else.
 */
export function distinctExamples(examples: readonly Example[]): Example[] {
  const distinct = new Map<string, Example>();
  for (const example of examples) {
    const key = JSON.stringify([example.textHash, example.labels.toSorted()]);
    const known = distinct.get(key);
    if (!known || (example.isConfirmed && !known.isConfirmed)) distinct.set(key, example);
  }
  return [...distinct.values()];
}

/**
 * Suggests labels for a text from the most similar examples: up to three, the best first, or none
 * if they are not similar enough or do not agree. Examples with the same text as `textHash` are
 * left out, which `measure` needs.
 */
export function suggestLabels(
  vector: Float32Array,
  examples: readonly Example[],
  textHash?: string,
): Ranked[] {
  const nearest: { example: Example; similarity: number }[] = [];
  for (const example of examples) {
    if (example.textHash === textHash) continue;
    const similarity = dotProduct(vector, example.vector);
    if (similarity < MIN_SIMILARITY) continue;
    if (nearest.length === NEIGHBOURS && similarity <= nearest.at(-1)!.similarity) continue;
    // Equal ones stay in the order of the examples.
    const at = nearest.findLastIndex((other) => other.similarity >= similarity) + 1;
    nearest.splice(at, 0, { example, similarity });
    nearest.length = Math.min(nearest.length, NEIGHBOURS);
  }
  if (nearest.length === 0) return [];

  const best = nearest[0]!.similarity;
  const labels = new Map<string, { weight: number; basedOn: string[] }>();
  let total = 0;
  for (const { example, similarity } of nearest) {
    const weight =
      Math.exp((similarity - best) / SHARPNESS) * (example.isConfirmed ? CONFIRMED_WEIGHT : 1);
    total += weight;
    for (const label of example.labels) {
      const entry = labels.get(label) ?? { weight: 0, basedOn: [] };
      entry.weight += weight;
      entry.basedOn.push(example.eventId);
      labels.set(label, entry);
    }
  }
  const ranked = Array.from(labels, ([label, { weight, basedOn }]) => ({
    label,
    score: weight / total,
    basedOn: basedOn.slice(0, MAX_BASED_ON),
  })).toSorted((a, b) => b.score - a.score || (a.label < b.label ? -1 : 1));
  if (ranked[0]!.score < MIN_FIRST) return [];
  return ranked.slice(0, MAX_SUGGESTIONS).filter(({ score }) => score >= MIN_FURTHER);
}

/** What a person decided about an event. */
export interface PastDecision {
  textHash: string;
  vector: Float32Array;
  /** What they chose. Empty if they only refused suggestions. */
  chosen: readonly string[];
  refused: readonly string[];
}

export interface Quality {
  /** Decisions for which there would have been a suggestion. */
  checked: number;
  /** Of these, those where the first suggestion was right. */
  right: number;
}

/**
 * Tries the suggestions on past decisions, each one held back: what is known about the same text is
 * not used. Every text counts once. A refused suggestion counts only if it would be made again.
 */
export function* measure(
  decisions: readonly PastDecision[],
  examples: readonly Example[],
): Generator<undefined, Quality> {
  const quality = { checked: 0, right: 0 };
  for (const { textHash, vector, chosen, refused } of onePerText(decisions)) {
    yield;
    const first = suggestLabels(vector, examples, textHash)[0]?.label;
    if (first === undefined) continue;
    if (chosen.length === 0 && !refused.includes(first)) continue;
    quality.checked += 1;
    if (chosen.includes(first)) quality.right += 1;
  }
  return quality;
}

/** The first decision about each text, one with a choice before one that only refuses. */
function onePerText(decisions: readonly PastDecision[]): PastDecision[] {
  const texts = new Map<string, PastDecision>();
  for (const decision of decisions) {
    const known = texts.get(decision.textHash);
    if (!known || (known.chosen.length === 0 && decision.chosen.length > 0)) {
      texts.set(decision.textHash, decision);
    }
  }
  return [...texts.values()];
}

/** What has to be reached before people see a kind of suggestion. */
export interface QualityLimit {
  requiredDecisions: number;
  /** From 0 to 1. */
  requiredPrecision: number;
}

export const isGoodEnough = (
  { checked, right }: Quality,
  { requiredDecisions, requiredPrecision }: QualityLimit,
): boolean => checked > 0 && checked >= requiredDecisions && right / checked >= requiredPrecision;

/** The similarity of two vectors of length 1. */
export function dotProduct(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let at = 0; at < a.length; at++) sum += a[at]! * b[at]!;
  return sum;
}
