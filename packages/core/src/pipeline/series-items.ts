import type { Candidate } from "../duplicates/compare.ts";
import { comparableText } from "../duplicates/similarity.ts";
import type { EventDate, SourceEvent } from "../events/source-event.ts";
import type { Position } from "../places/address.ts";
import type { RuleOutcome } from "../rules/engine.ts";
import type { PipelineEvent, PipelineSource } from "./pipeline.ts";

/** An event after the rules, together with what is known about its source. */
export interface RuledEvent {
  input: PipelineEvent;
  source: PipelineSource;
  outcome: RuleOutcome;
  /** ID of the place, as far as it is certain. */
  placeId: string | null;
  /** Whether it says where it is. Otherwise `placeId` is that of its source. */
  namesPlace: boolean;
  /** Where it is exactly, if the source knows that. */
  position: Position | null;
}

/** What is published as one: a single event, or a series with its changed occurrences. */
export interface Item {
  main: RuledEvent;
  /** Changed occurrences that are kept, in the order of their original starts. */
  changes: RuledEvent[];
  /** Original starts of changed occurrences that a filter rule dropped. */
  droppedDates: EventDate[];
}

export type DatesOf = (event: Pick<SourceEvent, "time" | "recurrence">) => EventDate[];

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Differs for every source event, and depends only on what the source says. */
export const keyOf = ({ source, event }: PipelineEvent) =>
  JSON.stringify([source, event.uid, event.recurrenceId]);

/**
 * Puts changed occurrences to their series. One whose series is missing or was dropped is
 * published on its own.
 */
export function toItems(events: readonly RuledEvent[]): Item[] {
  const seriesKey = ({ input: { source, event } }: RuledEvent) =>
    JSON.stringify([source, event.uid]);
  const sorted = events.toSorted((a, b) => byText(keyOf(a.input), keyOf(b.input)));

  const items: Item[] = [];
  const series = new Map<string, Item>();
  for (const ruled of sorted) {
    const { event } = ruled.input;
    if (event.recurrenceId !== null || ruled.outcome.droppedBy) continue;
    const item: Item = { main: ruled, changes: [], droppedDates: [] };
    items.push(item);
    if (event.recurrence) series.set(seriesKey(ruled), item);
  }
  for (const ruled of sorted) {
    const { recurrenceId } = ruled.input.event;
    if (recurrenceId === null) continue;
    const item = series.get(seriesKey(ruled));
    if (ruled.outcome.droppedBy) item?.droppedDates.push(recurrenceId);
    else if (item) item.changes.push(ruled);
    else items.push({ main: ruled, changes: [], droppedDates: [] });
  }
  return items;
}

const startOf = ({ time }: SourceEvent): EventDate => (time.allDay ? time.startsOn : time.startsAt);

/** The form in which an item is compared with others. */
export function toCandidate(
  { main, changes, droppedDates }: Item,
  venueIds: ReadonlySet<string>,
  datesOf: DatesOf,
): Candidate {
  const { input, source, outcome, placeId } = main;
  const { event } = outcome;
  let dates = [startOf(event)];
  if (event.recurrence) {
    const replaced = new Set([
      ...droppedDates,
      ...changes.flatMap((change) => change.input.event.recurrenceId ?? []),
    ]);
    const current = [
      ...datesOf(event).filter((date) => !replaced.has(date)),
      ...changes
        .filter((change) => change.outcome.event.status !== "cancelled")
        .flatMap((change) => datesOf(change.outcome.event)),
    ];
    // A series without dates in the window is still an event with a start.
    if (current.length > 0) dates = [...new Set(current)].toSorted(byText);
  }
  return {
    id: input.id,
    key: keyOf(input),
    source: source.slug,
    audience: `${event.visibility} ${source.publishable}`,
    uid: event.uid,
    title: comparableText(event.title),
    location: comparableText(event.location),
    venueId: placeId !== null && venueIds.has(placeId) ? placeId : null,
    dates,
  };
}
