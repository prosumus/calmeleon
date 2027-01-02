import { placeChains, type PlaceNode } from "./place-tree.ts";

/** Longer texts are read only up to here. */
const MAX_LENGTH = 1_000;

/** What is known about a place to recognise it in a text. */
export interface KnownPlace extends PlaceNode {
  aliases: readonly string[];
  address: string | null;
}

/** What an admin decided about a text. `placeId` is `null` if it means no place. */
export interface PlaceDecision {
  /** As `locationKey` makes it. */
  text: string;
  placeId: string | null;
}

export interface PlaceMatch {
  /** The place the text means for certain, which can be less precise than the text. */
  placeId: string | null;
  /** A better one that is not certain. A person has to confirm it. */
  suggestion: string | null;
}

/** What a source says about a place beside its main text. */
export interface PlaceHints {
  shortName: string | null;
  address: string | null;
}

/**
 * @param nearId the place of the source: helps if a name exists in several towns
 * @param hints can make a place certain or more precise, but never contradict the text
 */
export type PlaceFinder = (
  text: string | null,
  nearId: string | null,
  hints?: PlaceHints,
) => PlaceMatch;

const NOTHING: PlaceMatch = { placeId: null, suggestion: null };

/** Stands between two texts, so that no name is found across them. */
const BREAK = "|";

/** Words that say nothing about the place. */
const FILLERS = new Set(
  "| am an auf bei beim d das dem den der des die im in ins und vom von zu zum zur".split(" "),
);

/** A number such as `2.14` or `C-12` stays one word, so that "Room 2" is not found in it. */
const WORD =
  /(?:(?<![\p{L}\p{M}\p{N}])\p{L}|[\p{L}\p{M}\p{N}]*\p{N})(?:[./-](?=\p{N})[\p{L}\p{M}\p{N}]+)+|[\p{L}\p{M}\p{N}]+/gu;

/** The words of a text, without differences in case, punctuation and the spelling of "street". */
function wordsOf(text: string): string[] {
  const folded = text.slice(0, MAX_LENGTH).normalize("NFC").toLowerCase().replaceAll("ß", "ss");
  return (folded.match(WORD) ?? []).map((word) => word.replace(/strasse$/, "str"));
}

/** The form in which texts are compared with decisions. Empty if the text says nothing. */
export const locationKey = (text: string): string => wordsOf(text).join(" ");

interface Phrase {
  place: KnownPlace;
  words: string[];
}

/** Prepares the recognition of places in texts. Needs the whole tree. */
export function createPlaceFinder(
  places: readonly KnownPlace[],
  decisions: readonly PlaceDecision[],
): PlaceFinder {
  const chains = placeChains(places);
  const decided = new Map(decisions.map(({ text, placeId }) => [text, placeId]));
  const phrases = new Map<string, Phrase[]>();
  for (const place of places) {
    for (const name of [place.name, ...place.aliases, place.address ?? ""]) {
      const words = wordsOf(name);
      if (words[0] === undefined) continue;
      phrases.set(words[0], [...(phrases.get(words[0]) ?? []), { place, words }]);
    }
  }

  // Many events have the same text.
  const known = new Map<string, PlaceMatch>();
  const lookUp = (words: readonly string[], nearId: string | null): PlaceMatch => {
    const cacheKey = `${nearId} ${words.join(" ")}`;
    let match = known.get(cacheKey);
    if (!match) {
      match = find(words, phrases, chains, (nearId !== null && chains.get(nearId)) || []);
      known.set(cacheKey, match);
    }
    return match;
  };

  return (text, nearId, hints) => {
    const words = wordsOf(text ?? "");
    const decision = decided.get(words.join(" "));
    if (decision !== undefined) return { placeId: decision, suggestion: null };
    const all = [words, wordsOf(hints?.shortName ?? ""), wordsOf(hints?.address ?? "")].filter(
      ({ length }) => length > 0,
    );
    if (all.length === 0) return { placeId: nearId, suggestion: null };
    const match = words.length === 0 ? NOTHING : lookUp(words, nearId);
    if (all.length === 1 && words.length > 0) return match;

    const together = lookUp(
      all.flatMap((each, index) => (index === 0 ? each : [BREAK, ...each])),
      nearId,
    );
    const isInside = ({ placeId }: PlaceMatch) =>
      placeId !== null &&
      (match.placeId === null || chains.get(placeId)!.some(({ id }) => id === match.placeId));
    if (isInside(together)) return together;
    return { ...match, suggestion: match.suggestion ?? together.suggestion };
  };
}

function find(
  words: readonly string[],
  phrases: ReadonlyMap<string, readonly Phrase[]>,
  chains: ReadonlyMap<string, readonly KnownPlace[]>,
  near: readonly KnownPlace[],
): PlaceMatch {
  const mentions = findMentions(words, phrases);
  if (mentions.size === 0) return NOTHING;
  const isMentioned = (place: KnownPlace | undefined) => place !== undefined && mentions.has(place);
  const cityOf = (chain: readonly KnownPlace[]) => chain.find(({ kind }) => kind === "city");
  const meaningful = words.flatMap((word, at) => (FILLERS.has(word) ? [] : [at]));

  const candidates = Array.from(mentions.keys(), (place) => {
    const chain = chains.get(place.id)!;
    return {
      place,
      chain,
      covered: new Set(chain.flatMap((each) => [...(mentions.get(each) ?? [])])),
    };
  });
  type Candidate = (typeof candidates)[number];

  /** Whether the building is named as well, without which "Room 1" could be anywhere. */
  const isAnchored = ({ chain }: Candidate) => {
    const site =
      chain.find(({ kind }) => kind === "building") ??
      chain.findLast(({ kind }) => kind === "area") ??
      chain[0];
    return isMentioned(site);
  };

  /** Whether the text also names something that is neither the candidate nor inside of it. */
  const isContradicted = (candidate: Candidate) =>
    candidates.some(
      (other) =>
        !other.chain.includes(candidate.place) &&
        isAnchored(other) &&
        [...mentions.get(other.place)!].some((at) => !candidate.covered.has(at)),
    );

  const isCertain = (candidate: Candidate) => {
    const { place, chain, covered } = candidate;
    if (place.kind === "country" || !isAnchored(candidate) || isContradicted(candidate)) {
      return false;
    }
    const city = cityOf(chain);
    if (isMentioned(city)) return true;
    // Another word could be the name of a town that nobody has entered.
    const nearCity = cityOf(near);
    return meaningful.every((at) => covered.has(at)) && (!nearCity || nearCity === city);
  };

  /** The one that explains most of the text, or none if several do. */
  const best = (among: readonly Candidate[]): string | null => {
    const most = Math.max(...among.map(({ covered }) => covered.size));
    const top = among.filter(({ covered }) => covered.size === most);
    // If nothing in the text speaks for the inner one of two, it is the outer one.
    const outer = top.filter(
      ({ place, chain }) =>
        !top.some((other) => other.place !== place && chain.includes(other.place)),
    );
    const shared = ({ chain }: Candidate) => chain.filter((place) => near.includes(place)).length;
    const nearest = Math.max(...outer.map(shared));
    const [only, ...others] = outer.filter((candidate) => shared(candidate) === nearest);
    return only && others.length === 0 ? only.place.id : null;
  };

  const placeId = best(candidates.filter(isCertain));
  const likely = best(candidates.filter(({ place }) => place.kind !== "country"));
  return { placeId, suggestion: likely === placeId ? null : likely };
}

/** The places whose names, other names or addresses are in the text, with the words they take. */
function findMentions(
  words: readonly string[],
  phrases: ReadonlyMap<string, readonly Phrase[]>,
): Map<KnownPlace, Set<number>> {
  const mentions = new Map<KnownPlace, Set<number>>();
  words.forEach((first, start) => {
    for (const phrase of phrases.get(first) ?? []) {
      if (!phrase.words.every((word, index) => words[start + index] === word)) continue;
      const end = start + phrase.words.length;
      if (!isWhole(phrase, words[end])) continue;
      const taken = mentions.get(phrase.place) ?? new Set();
      for (let at = start; at < end; at++) taken.add(at);
      mentions.set(phrase.place, taken);
    }
  });
  return mentions;
}

/** Whether a name ends where it was found, so that "Room 1 b" and "Hall 3" stay different. */
function isWhole({ place, words }: Phrase, next: string | undefined): boolean {
  if (next === undefined) return true;
  if (/\p{N}$/u.test(words.at(-1)!) && /^\p{L}$/u.test(next)) return false;
  // Some towns are called like ordinary words, such as Halle.
  return place.kind !== "city" || !/^\p{N}/u.test(next);
}
