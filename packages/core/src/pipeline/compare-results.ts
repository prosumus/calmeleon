import type { EventTime } from "../events/source-event.ts";
import type { EventContent } from "./merge.ts";
import type { PipelineResult } from "./pipeline.ts";

/** An event of a pipeline result, in short. */
export interface EventSummary {
  /** The source events behind it, the most important first. */
  sourceEventIds: string[];
  title: string | null;
  time: EventTime;
  /** Path of its unit. */
  unit: string | null;
}

/** What another rule set changes about the published events. */
export interface PipelineChanges {
  /** Events that disappear, because a rule drops all that is behind them. */
  dropped: EventSummary[];
  /** Events that are published, but were dropped before. */
  restored: EventSummary[];
  /** Events that get another unit, or none. */
  reassigned: { event: EventSummary; unit: string | null }[];
  /** Events that several events become one of. */
  merged: { event: EventSummary; from: EventSummary[] }[];
  /** Events that become several. */
  split: { event: EventSummary; into: EventSummary[] }[];
  /** Events that stay one event but get other contents. */
  changed: { event: EventSummary; after: EventSummary; fields: ContentField[] }[];
}

export type ContentField = Exclude<keyof EventContent, "unit">;

const contentFields = [
  "title",
  "description",
  "location",
  "placeId",
  "url",
  "organizerName",
  "categories",
  "time",
  "timeZone",
  "status",
  "visibility",
  "recurrence",
] as const satisfies ContentField[];

/** An event or a changed occurrence of a series. */
interface Entry extends EventContent {
  sourceEventIds: string[];
  /** The whole event it belongs to. */
  whole: Entry[];
}

/** Compares two results of `runPipeline` on the same stored events. */
export function compareResults(
  before: Pick<PipelineResult, "events">,
  after: Pick<PipelineResult, "events">,
): PipelineChanges {
  const [old, current] = [toEntries(before), toEntries(after)];
  const [oldBySource, currentBySource] = [bySourceEvent(old), bySourceEvent(current)];

  /** The whole events of `other` that have something in common with this one. */
  const counterparts = (whole: Entry[], other: Map<string, Entry>) => [
    ...new Set(
      whole.flatMap(({ sourceEventIds }) =>
        sourceEventIds.flatMap((id) => other.get(id)?.whole ?? []),
      ),
    ),
  ];
  const wholesOf = (entries: Entry[]) => [...new Set(entries.map(({ whole }) => whole))];
  const related = (whole: Entry[], other: Map<string, Entry>) =>
    wholesOf(counterparts(whole, other)).map(([main]) => summarize(main!));

  const isIn = (entries: Map<string, Entry>) => (entry: Entry) =>
    entry.sourceEventIds.some((id) => entries.has(id));
  const changes: PipelineChanges = {
    dropped: old.filter((entry) => !isIn(currentBySource)(entry)).map(summarize),
    restored: current.filter((entry) => !isIn(oldBySource)(entry)).map(summarize),
    reassigned: [],
    merged: [],
    split: [],
    changed: [],
  };

  for (const whole of wholesOf(current)) {
    const from = related(whole, oldBySource);
    if (from.length > 1) changes.merged.push({ event: summarize(whole[0]!), from });
  }
  for (const whole of wholesOf(old)) {
    const into = related(whole, currentBySource);
    if (into.length > 1) changes.split.push({ event: summarize(whole[0]!), into });
  }
  for (const entry of old) {
    const successorId = entry.sourceEventIds.find((id) => currentBySource.has(id));
    const successor = successorId === undefined ? undefined : currentBySource.get(successorId);
    if (!successor) continue;
    if (entry.unit !== successor.unit) {
      changes.reassigned.push({ event: summarize(entry), unit: successor.unit });
    }
    // Other contents follow from a merge or split, which is listed already.
    if (!sameMembers(entry, successor)) continue;
    const fields = contentFields.filter((field) => !isEqual(entry[field], successor[field]));
    if (fields.length > 0) {
      changes.changed.push({ event: summarize(entry), after: summarize(successor), fields });
    }
  }
  return changes;
}

function toEntries({ events }: Pick<PipelineResult, "events">): Entry[] {
  return events.flatMap(({ changes, ...event }) => {
    const whole: Entry[] = [];
    whole.push({ ...event, whole }, ...changes.map((change) => ({ ...change, whole })));
    return whole;
  });
}

const bySourceEvent = (entries: Entry[]) =>
  new Map(entries.flatMap((entry) => entry.sourceEventIds.map((id) => [id, entry] as const)));

const summarize = ({ sourceEventIds, title, time, unit }: Entry): EventSummary => ({
  sourceEventIds,
  title,
  time,
  unit,
});

const sameMembers = (a: Entry, b: Entry) =>
  isEqual(a.sourceEventIds.toSorted(), b.sourceEventIds.toSorted());

/** Both come from the same code and the same stored data, so even the order of keys is equal. */
const isEqual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
