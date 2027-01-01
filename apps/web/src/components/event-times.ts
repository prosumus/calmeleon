import { DEFAULT_TIME_ZONE, type EventTime, type Occurrence } from "@calmeleon/core";

/** Which message under `eventTime` shows the time, and its values. */
export function eventTimes(time: EventTime): {
  key: "allDay" | "allDays" | "timed";
  start: Date;
  end: Date;
} {
  if (!time.allDay) {
    return { key: "timed", start: new Date(time.startsAt), end: new Date(time.endsAt) };
  }
  const first = Temporal.PlainDate.from(time.startsOn);
  const last = Temporal.PlainDate.from(time.endsOn).subtract({ days: 1 });
  const key = Temporal.PlainDate.compare(first, last) < 0 ? "allDays" : "allDay";
  return { key, start: dayAsDate(first), end: dayAsDate(last) };
}

/** A day as the formatter takes it. Noon in UTC is the same day in every European time zone. */
export const dayAsDate = (day: Temporal.PlainDate) => new Date(`${day.toString()}T12:00:00Z`);

/** The day of a moment in the time zone of the website. */
export const dayOf = (moment: Date): Temporal.PlainDate =>
  Temporal.Instant.fromEpochMilliseconds(moment.getTime())
    .toZonedDateTimeISO(DEFAULT_TIME_ZONE)
    .toPlainDate();

/** One date of an event for the website: its day, and the message under `calendar.times`. */
export interface ShownTime {
  /** The first day, as `dayAsDate` gives it. */
  day: Date;
  key: "allDay" | "allDays" | "moment" | "sameDay" | "severalDays";
  start: Date;
  end: Date;
}

export function shownTime({ startsAt, endsAt, startsOn, endsOn }: Occurrence): ShownTime {
  if (startsOn && endsOn) {
    const { key, start, end } = eventTimes({ allDay: true, startsOn, endsOn });
    return { key: key === "allDays" ? key : "allDay", day: start, start, end };
  }
  const [start, end] = [new Date(startsAt), new Date(endsAt)];
  const day = dayOf(start);
  const key = startsAt === endsAt ? "moment" : isShort(start, end, day) ? "sameDay" : "severalDays";
  return { day: dayAsDate(day), key, start, end };
}

/** Ends on the same day, or in the night after it, where the time alone is clear. */
const isShort = (start: Date, end: Date, day: Temporal.PlainDate) =>
  dayOf(end).equals(day) || end.getTime() - start.getTime() < 12 * 3_600_000;

/** Puts dates under their days. What began before `from` is still going on and comes under it. */
export function groupByDay<T extends { occurrence: Occurrence }>(
  items: readonly T[],
  from: Temporal.PlainDate,
): { day: Date; items: T[] }[] {
  const earliest = dayAsDate(from).getTime();
  const groups = Map.groupBy(items, ({ occurrence }) =>
    Math.max(shownTime(occurrence).day.getTime(), earliest),
  );
  return [...groups]
    .toSorted(([a], [b]) => a - b)
    .map(([day, grouped]) => ({ day: new Date(day), items: grouped }));
}
