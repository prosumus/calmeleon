import type { Instant } from "../events/source-event.ts";
import type { DuplicateRule } from "../rules/rule-set.ts";
import { similarity } from "./similarity.ts";
import {
  compareCandidates,
  type Candidate,
  type Comparison,
  type PossibleDuplicateReason,
} from "./compare.ts";

/** What an editor decided about two source events. The order of the two does not matter. */
export interface Decision {
  firstId: string;
  secondId: string;
  verdict: "same" | "different";
  decidedAt: Instant;
}

/** Two source events of which the language model finds that they mean the same. */
export type SimilarPair = Pick<Decision, "firstId" | "secondId">;

/** Two events that may be the same, for an editor to decide. */
export interface PossibleDuplicate {
  /** The smaller ID. */
  firstId: string;
  secondId: string;
  reason: PossibleDuplicateReason;
  /** Name of the rule that applied. Empty for the reason `meaning`. */
  rule: string;
  /** Of the titles, from 0 to 1. */
  similarity: number;
}

export interface Duplicates {
  /** Every candidate is in exactly one group, alone if it has no duplicate. */
  groups: Candidate[][];
  /** At most one pair for any two groups. */
  possible: PossibleDuplicate[];
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const pairKey = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);

/**
 * Finds out which events are the same. The result depends on neither the order of the candidates
 * nor that of the decisions. What only the language model finds similar is never joined, and it
 * counts only where neither a rule nor an editor has said anything.
 */
export function findDuplicates(
  candidates: readonly Candidate[],
  rules: readonly DuplicateRule[],
  decisions: readonly Decision[],
  similar: readonly SimilarPair[] = [],
): Duplicates {
  const sorted = candidates.toSorted((a, b) => byText(a.key, b.key));
  const decided = resolveDecisions(sorted, decisions);
  const blocks = joinDecided(sorted, decided);
  const pairs = comparePairs(sorted, rules);
  const groups = joinByRules(sorted, blocks, pairs, decided);
  return {
    groups: [...new Set(groups)].map((members) => members.map((index) => sorted[index]!)),
    possible: listPossible(sorted, groups, pairs, decided, similar),
  };
}

interface IndexedDecision {
  a: number;
  b: number;
  verdict: Decision["verdict"];
}
interface Pair {
  a: number;
  b: number;
  result: Comparison;
}
/** For each candidate, by its index, the members of its group. Members share one array. */
type Groups = number[][];

/** Decisions about known candidates, newest first. */
function resolveDecisions(candidates: Candidate[], decisions: readonly Decision[]) {
  const indexes = new Map(candidates.map(({ id }, index) => [id, index]));
  return decisions
    .flatMap(({ firstId, secondId, verdict, decidedAt }) => {
      const [a, b] = [indexes.get(firstId), indexes.get(secondId)];
      if (a === undefined || b === undefined) return [];
      // What only some people may see must never get into an event that others see.
      if (verdict === "same" && candidates[a]!.audience !== candidates[b]!.audience) return [];
      return [{ a: Math.min(a, b), b: Math.max(a, b), verdict, decidedAt }];
    })
    .toSorted((x, y) => byText(y.decidedAt, x.decidedAt) || x.a - y.a || x.b - y.b);
}

const differentPairs = (decided: IndexedDecision[]) =>
  new Set(
    decided.filter(({ verdict }) => verdict === "different").map(({ a, b }) => pairKey(a, b)),
  );

function union(groups: Groups, a: number, b: number): void {
  const members = [...groups[a]!, ...groups[b]!].toSorted((x, y) => x - y);
  for (const member of members) groups[member] = members;
}

const somePair = (a: number[], b: number[], test: (x: number, y: number) => boolean) =>
  a.some((x) => b.some((y) => test(x, y)));

/** Joins what editors called the same. If decisions contradict each other, the older gives way. */
function joinDecided(candidates: Candidate[], decided: IndexedDecision[]): Groups {
  const different = differentPairs(decided);
  const blocks = candidates.map((_, index) => [index]);
  for (const { a, b, verdict } of decided) {
    if (verdict !== "same" || blocks[a] === blocks[b]) continue;
    if (!somePair(blocks[a]!, blocks[b]!, (x, y) => different.has(pairKey(x, y)))) {
      union(blocks, a, b);
    }
  }
  return blocks;
}

/** Compares all pairs from different sources that have a start in common. */
function comparePairs(candidates: Candidate[], rules: readonly DuplicateRule[]): Pair[] {
  if (rules.length === 0) return [];
  const byDate = new Map<string, number[]>();
  const pairs: Pair[] = [];
  candidates.forEach((candidate, b) => {
    const seen = new Set<number>();
    for (const date of candidate.dates) {
      const slot = `${candidate.audience} ${date}`;
      const others = byDate.get(slot);
      if (!others) {
        byDate.set(slot, [b]);
        continue;
      }
      for (const a of others) {
        if (candidates[a]!.source === candidate.source || seen.has(a)) continue;
        seen.add(a);
        const result = compareCandidates(candidates[a]!, candidate, rules);
        if (result) pairs.push({ a, b, result });
      }
      others.push(b);
    }
  });
  return pairs;
}

/**
 * Joins what the rules merge, most similar titles first. Two groups are joined only if everything
 * in one fits everything in the other. What editors joined counts as one event here: it fits if
 * any part of it does, because they said that all parts are the same.
 */
function joinByRules(
  candidates: Candidate[],
  blocks: Groups,
  pairs: Pair[],
  decided: IndexedDecision[],
): Groups {
  const merging = new Set<string>();
  const separate = differentPairs(decided);
  for (const { a, b, result } of pairs) {
    if (result.verdict === "merge") merging.add(pairKey(a, b));
    if (result.verdict === "distinct") separate.add(pairKey(a, b));
  }
  const blockFits = (p: number[], q: number[]) =>
    somePair(p, q, (x, y) => merging.has(pairKey(x, y))) &&
    !somePair(
      p,
      q,
      (x, y) => separate.has(pairKey(x, y)) || candidates[x]!.source === candidates[y]!.source,
    );
  const blocksOf = (members: number[]) => [...new Set(members.map((index) => blocks[index]!))];

  const groups = [...blocks];
  const merges = pairs
    .filter(({ result }) => result.verdict === "merge")
    .toSorted((x, y) => y.result.similarity - x.result.similarity || x.a - y.a || x.b - y.b);
  for (const { a, b } of merges) {
    if (groups[a] === groups[b]) continue;
    const others = blocksOf(groups[b]!);
    if (blocksOf(groups[a]!).every((p) => others.every((q) => blockFits(p, q)))) {
      union(groups, a, b);
    }
  }
  return groups;
}

/** One pair for any two groups that may be the same and about which no editor has decided. */
function listPossible(
  candidates: Candidate[],
  groups: Groups,
  pairs: Pair[],
  decided: IndexedDecision[],
  similar: readonly SimilarPair[],
): PossibleDuplicate[] {
  const groupPair = (a: number, b: number) => pairKey(groups[a]![0]!, groups[b]![0]!);
  const settled = new Set(decided.map(({ a, b }) => groupPair(a, b)));
  const possible = new Map<string, PossibleDuplicate>();
  const open = pairs
    .filter(({ a, b, result }) => result.verdict !== "distinct" && groups[a] !== groups[b])
    .toSorted((x, y) => y.result.similarity - x.result.similarity || x.a - y.a || x.b - y.b);
  const add = (a: number, b: number, why: Omit<PossibleDuplicate, "firstId" | "secondId">) => {
    const key = groupPair(a, b);
    if (settled.has(key) || possible.has(key)) return;
    const [firstId, secondId] = [candidates[a]!.id, candidates[b]!.id].toSorted(byText) as [
      string,
      string,
    ];
    possible.set(key, { firstId, secondId, ...why });
  };
  for (const { a, b, result } of open) {
    const { rule, similarity } = result;
    add(a, b, { reason: result.verdict === "review" ? result.reason : "group", rule, similarity });
  }

  const distinct = new Set(
    pairs.filter(({ result }) => result.verdict === "distinct").map(({ a, b }) => groupPair(a, b)),
  );
  const indexes = new Map(candidates.map(({ id }, index) => [id, index]));
  const found = similar
    .flatMap(({ firstId, secondId }) => {
      const [a, b] = [indexes.get(firstId), indexes.get(secondId)];
      return a === undefined || b === undefined ? [] : [{ a: Math.min(a, b), b: Math.max(a, b) }];
    })
    .toSorted((x, y) => x.a - y.a || x.b - y.b);
  for (const { a, b } of found) {
    if (distinct.has(groupPair(a, b)) || !canMeanTheSame(candidates, groups[a]!, groups[b]!)) {
      continue;
    }
    const [first, second] = [candidates[a]!.title, candidates[b]!.title];
    // The model rates courses A1 and B1 as nearly equal.
    if (first?.numbers && second?.numbers && first.numbers !== second.numbers) continue;
    add(a, b, {
      reason: "meaning",
      rule: "",
      similarity: first && second ? similarity(first, second) : 0,
    });
  }
  return [...possible.values()];
}

/** Whether a rule could join the two groups: the same limits hold for what the model finds. */
function canMeanTheSame(candidates: Candidate[], first: number[], second: number[]): boolean {
  const has = (test: (x: Candidate, y: Candidate) => boolean) =>
    somePair(first, second, (x, y) => test(candidates[x]!, candidates[y]!));
  return (
    first !== second &&
    !has((x, y) => x.source === y.source || x.audience !== y.audience) &&
    has((x, y) => x.dates.some((date) => y.dates.includes(date)))
  );
}
