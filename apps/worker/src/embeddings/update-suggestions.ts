import { createHash } from "node:crypto";
import { setImmediate as breathe } from "node:timers/promises";

import type { Database, EventVector, LabelledEvent, SuggestionInput } from "@calmeleon/db";
import {
  distinctExamples,
  type Example,
  isGoodEnough,
  measure,
  type PastDecision,
  type Quality,
  suggestLabels,
} from "@calmeleon/ml";

/** The kinds that give an event a label. */
const kinds = ["unit", "category"] as const;
type LabelKind = (typeof kinds)[number];

/** The field that an editor corrects to choose a label. */
const fieldOf = { unit: "unitId", category: "categories" } as const;

const labelsOf = (kind: LabelKind, { unitId, categories }: LabelledEvent): readonly string[] =>
  kind === "category" ? categories : unitId === null ? [] : [unitId];

/** Everything that decides the suggestions of a kind. */
export interface SuggestionData {
  examples: Example[];
  decisions: PastDecision[];
  /** Events without a label. */
  targets: EventVector[];
  /** What nobody wants to see again, by event. */
  refused: ReadonlyMap<string, readonly string[]>;
}

export interface SuggestionUpdate extends Quality {
  kind: LabelKind;
  /** Whether the kind is switched on and good enough. */
  isShown: boolean;
  /** Suggestions that wait for a person. */
  open: number;
}

/**
 * Checks each kind of suggestion on past decisions, and makes new suggestions if it is good enough.
 * `done` remembers, for one process, what the last run worked on: with the same data it would only
 * find the same again.
 */
export async function updateSuggestions(
  database: Database,
  model: string,
  now: Date,
  { signal, done }: { signal: AbortSignal; done: Map<string, string> },
): Promise<SuggestionUpdate[]> {
  const updates: SuggestionUpdate[] = [];
  for (const kind of kinds) {
    const setting = await database.suggestionSettings.get(kind);
    if (!setting.isEnabled) {
      await database.suggestions.replaceOpen(kind, model, []);
      done.delete(kind);
      continue;
    }
    const data = await loadSuggestionData(database, kind, model, now);
    const state = fingerprint([model, setting.requiredDecisions, setting.requiredPrecision], data);
    if (done.get(kind) === state) continue;

    const quality = await run(measure(data.decisions, data.examples), signal);
    await database.suggestionSettings.setQuality(kind, quality, now);
    const isShown = isGoodEnough(quality, setting);
    const wanted = isShown ? await run(suggestForAll(data), signal) : [];
    await database.suggestions.replaceOpen(kind, model, wanted);
    done.set(kind, state);
    updates.push({ kind, ...quality, isShown, open: wanted.length });
  }
  return updates;
}

async function loadSuggestionData(
  { eventEmbeddings, eventCorrections, suggestions }: Database,
  kind: LabelKind,
  model: string,
  now: Date,
): Promise<SuggestionData> {
  const vectors = new Map((await eventEmbeddings.list(model)).map((row) => [row.eventId, row]));
  const corrected = new Set(
    (await eventCorrections.list())
      .filter(({ field }) => field === fieldOf[kind])
      .map(({ eventId }) => eventId),
  );
  const accepted = new Map<string, string[]>();
  const refused = new Map<string, string[]>();
  for (const { eventId, value, status } of await suggestions.listDecided(kind)) {
    const values = status === "accepted" ? accepted : refused;
    values.set(eventId, [...(values.get(eventId) ?? []), value]);
  }

  const data = {
    examples: [] as Example[],
    decisions: [] as PastDecision[],
    targets: [] as EventVector[],
    refused,
  };
  // In a fixed order, so that equal data gives equal results.
  const events = (await suggestions.listLabelled(now)).toSorted((a, b) => (a.id < b.id ? -1 : 1));
  for (const event of events) {
    const row = vectors.get(event.id);
    if (!row) continue;
    const { textHash, vector } = row;
    const labels = labelsOf(kind, event);
    const isConfirmed = corrected.has(event.id);
    if (labels.length > 0) {
      data.examples.push({ eventId: event.id, textHash, vector, labels, isConfirmed });
    }
    const chosen = isConfirmed ? labels : [];
    const notWanted = refused.get(event.id) ?? [];
    if (chosen.length > 0 || notWanted.length > 0) {
      data.decisions.push({ textHash, vector, chosen, refused: notWanted });
    }
    // Who accepts one of three categories may still want the other two.
    const fromSuggestions = accepted.get(event.id) ?? [];
    const isOpen = kind === "category" && labels.every((label) => fromSuggestions.includes(label));
    // Somebody who took the label away on purpose needs no suggestion.
    const isCleared = isConfirmed && labels.length === 0;
    if (event.isUpcoming && !isCleared && (labels.length === 0 || isOpen)) data.targets.push(row);
  }
  return { ...data, examples: distinctExamples(data.examples) };
}

function* suggestForAll({
  targets,
  examples,
  refused,
}: SuggestionData): Generator<undefined, SuggestionInput[]> {
  const wanted: SuggestionInput[] = [];
  const byText = new Map<string, ReturnType<typeof suggestLabels>>();
  for (const { eventId, textHash, vector } of targets) {
    let ranked = byText.get(textHash);
    if (!ranked) {
      yield;
      ranked = suggestLabels(vector, examples);
      byText.set(textHash, ranked);
    }
    for (const { label, score, basedOn } of ranked) {
      if (!refused.get(eventId)?.includes(label)) {
        wanted.push({ eventId, value: label, score, basedOn });
      }
    }
  }
  return wanted;
}

/** Runs a long calculation in small steps, so that the worker stays responsive. */
async function run<Result>(
  calculation: Generator<undefined, Result>,
  signal: AbortSignal,
): Promise<Result> {
  for (;;) {
    signal.throwIfAborted();
    const step = calculation.next();
    if (step.done) return step.value;
    await breathe();
  }
}

function fingerprint(settings: unknown[], data: SuggestionData): string {
  const { examples, decisions, targets, refused } = data;
  return createHash("sha256")
    .update(
      JSON.stringify([
        settings,
        examples.map(({ eventId, textHash, labels, isConfirmed }) => [
          eventId,
          textHash,
          labels,
          isConfirmed,
        ]),
        decisions.map(({ textHash, chosen }) => [textHash, chosen]),
        targets.map(({ eventId, textHash }) => [eventId, textHash]),
        [...refused],
      ]),
    )
    .digest("hex");
}
