import type { EventDate, EventTime, Instant } from "../events/source-event.ts";
import { expandSeries, type SeriesWindow } from "./expand-series.ts";
import type { Repeating } from "./series.ts";

const MONTHS_BACK = 3;
const MONTHS_AHEAD = 18;

/** One date on which an event takes place. */
export interface Occurrence {
  startsAt: Instant;
  endsAt: Instant;
  /** Only for all-day events, whose instants are midnight in the event's time zone. */
  startsOn: EventDate | null;
  /** Exclusive. */
  endsOn: EventDate | null;
}

/** The window for which occurrences are stored. It stays the same for a whole day in UTC. */
export function occurrenceWindow(now: Instant): Required<Pick<SeriesWindow, "from" | "to">> {
  const today = Temporal.Instant.from(now).toZonedDateTimeISO("UTC").startOfDay();
  return {
    from: today.subtract({ months: MONTHS_BACK }).toInstant().toString(),
    to: today.add({ months: MONTHS_AHEAD }).toInstant().toString(),
  };
}

/**
 * Lists the occurrences of an event within a window.
 *
 * @param replaced original dates of changed occurrences. They are events of their own, so the
 *   series leaves these dates out, no matter where they were moved to.
 */
export function listOccurrences(
  { time, recurrence }: Repeating,
  replaced: readonly EventDate[],
  window: Required<SeriesWindow>,
): Occurrence[] {
  const event = {
    time,
    recurrence: recurrence && {
      ...recurrence,
      excluded: [...recurrence.excluded, ...replaced],
    },
  };
  const lengthOf = createLength(time, window.timeZone);
  return expandSeries(event, window).map(lengthOf);
}

function createLength(time: EventTime, timeZone: string): (start: EventDate) => Occurrence {
  if (!time.allDay) {
    const duration = Temporal.Instant.from(time.startsAt).until(time.endsAt);
    return (startsAt) => ({
      startsAt,
      endsAt: toText(Temporal.Instant.from(startsAt).add(duration)),
      startsOn: null,
      endsOn: null,
    });
  }
  const duration = Temporal.PlainDate.from(time.startsOn).until(time.endsOn);
  const midnight = (day: Temporal.PlainDate) => toText(day.toZonedDateTime(timeZone).toInstant());
  return (startsOn) => {
    const start = Temporal.PlainDate.from(startsOn);
    const end = start.add(duration);
    return {
      startsAt: midnight(start),
      endsAt: midnight(end),
      startsOn,
      endsOn: end.toString(),
    };
  };
}

const toText = (instant: Temporal.Instant) => instant.toString({ smallestUnit: "second" });
