import type {
  EventDate,
  EventStatus,
  EventTime,
  EventVisibility,
  Recurrence,
  SourceEvent,
} from "../events/source-event.ts";
import type { Position } from "../places/address.ts";
import type { Item, RuledEvent } from "./series-items.ts";

/** What is published of an event. */
export interface EventContent {
  title: string | null;
  description: string | null;
  location: string | null;
  url: string | null;
  /** Never an e-mail address. */
  organizerName: string | null;
  categories: string[];
  time: EventTime;
  /** Zone of a timed event; for an all-day event the one in which its days are counted. */
  timeZone: string;
  status: EventStatus;
  visibility: EventVisibility;
  recurrence: Recurrence | null;
  /** Path of the unit, or `null` if the event is unassigned. */
  unit: string | null;
  /** ID of the managed place. */
  placeId: string | null;
  /** Exact coordinates from a source. They are no managed place, and only help to show the event. */
  position: Position | null;
}

/** An event to publish, without the ID it will have. */
export interface DerivedEvent extends EventContent {
  /**
   * The source events behind it, the most important first. Changed occurrences that have no
   * event of their own are at the end.
   */
  sourceEventIds: string[];
  /** Changed occurrences of a series. */
  changes: DerivedChange[];
}

export interface DerivedChange extends EventContent {
  /** Original start of the occurrence. */
  recurrenceId: EventDate;
  sourceEventIds: string[];
}

/** Builds one event out of items that are the same. Each field comes from the first that has it. */
export function mergeItems(items: readonly Item[]): DerivedEvent {
  const ranked = items.toSorted(
    (a, b) =>
      b.main.source.priority - a.main.source.priority ||
      compareText(a.main.source.slug, b.main.source.slug) ||
      compareText(a.main.input.event.uid, b.main.input.event.uid) ||
      compareText(a.main.input.event.recurrenceId ?? "", b.main.input.event.recurrenceId ?? ""),
  );
  // If an editor joined a single event with a series, the series must not lose its dates.
  const lead = ranked.find(({ main }) => main.outcome.event.recurrence) ?? ranked[0]!;
  const content = mergeContent(
    ranked.map(({ main }) => main),
    lead.main,
  );
  const { recurrence } = content;
  if (recurrence && lead.droppedDates.length > 0) {
    const excluded = [...new Set([...recurrence.excluded, ...lead.droppedDates])];
    content.recurrence = { ...recurrence, excluded };
  }

  const changes = lead.changes.map((change): DerivedChange => {
    const recurrenceId = change.input.event.recurrenceId!;
    const same = ranked.flatMap((item) =>
      item.changes.filter(
        ({ input, outcome }) =>
          input.event.recurrenceId === recurrenceId &&
          outcome.event.visibility === change.outcome.event.visibility,
      ),
    );
    return {
      ...mergeContent(same, change),
      recurrenceId,
      sourceEventIds: same.map(({ input }) => input.id),
    };
  });

  const withOwnEvent = new Set(changes.flatMap(({ sourceEventIds }) => sourceEventIds));
  return {
    ...content,
    sourceEventIds: [
      ...ranked.map(({ main }) => main.input.id),
      ...ranked
        .flatMap((item) => item.changes.map(({ input }) => input.id))
        .filter((id) => !withOwnEvent.has(id)),
    ],
    changes,
  };
}

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** @param lead gives the dates */
function mergeContent(ranked: RuledEvent[], lead: RuledEvent): EventContent {
  const events = ranked.map(({ outcome }) => outcome.event);
  const first = <T>(value: (event: SourceEvent) => T | null): T | null => {
    for (const event of events) {
      const found = value(event);
      if (found !== null) return found;
    }
    return null;
  };
  const { event } = lead.outcome;
  return {
    title: first(({ title }) => title),
    description: first(({ description }) => description),
    location: first(({ location }) => location),
    url: first(({ url }) => url),
    // Many programs fill in the address where the name is missing.
    organizerName: first(({ organizer }) =>
      organizer?.name && !organizer.name.includes("@") ? organizer.name : null,
    ),
    categories: first(({ categories }) => (categories.length > 0 ? categories : null)) ?? [],
    time: hasDuration(event.time)
      ? event.time
      : (first(({ time }) => (hasDuration(time) && sameStart(time, event.time) ? time : null)) ??
        event.time),
    timeZone: event.time.allDay ? lead.source.timeZone : event.time.timeZone,
    status: events[0]!.status,
    visibility: event.visibility,
    recurrence: event.recurrence,
    placeId: placeOf(ranked),
    position: ranked.find(({ position }) => position !== null)?.position ?? null,
    unit: ranked.find(({ outcome }) => outcome.unit !== null)?.outcome.unit ?? null,
  };
}

/** What a source says about the place counts more than the place that the source stands for. */
const placeOf = (ranked: readonly RuledEvent[]): string | null =>
  (
    ranked.find(({ namesPlace, placeId }) => namesPlace && placeId !== null) ??
    (!ranked.some(({ namesPlace }) => namesPlace)
      ? ranked.find(({ placeId }) => placeId !== null)
      : undefined)
  )?.placeId ?? null;

const hasDuration = (time: EventTime) => time.allDay || time.startsAt !== time.endsAt;
const sameStart = (a: EventTime, b: EventTime) =>
  !a.allDay && !b.allDay && a.startsAt === b.startsAt;
