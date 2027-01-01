import type { RRuleTemporal } from "rrule-temporal";

import type { EventDate, EventTime, Instant, Recurrence } from "../events/source-event.ts";
import { createRule } from "./rule.ts";

/** An event with the fields that decide when it takes place. */
export interface Repeating {
  time: EventTime;
  recurrence: Recurrence | null;
}

/**
 * The dates of an event in one form for timed and all-day events. The days of an all-day event are
 * calculated as midnight in UTC, where no clock change can shift or remove one.
 */
export interface Series {
  start: Temporal.ZonedDateTime;
  /** Start and additional dates, in any order. Can contain excluded ones. */
  explicit: Temporal.ZonedDateTime[];
  /** Usable rules. Their methods still throw if they exceed the limits. */
  rules: RRuleTemporal[];
  isExcluded(date: Temporal.ZonedDateTime): boolean;
  endOf(date: Temporal.ZonedDateTime): Temporal.ZonedDateTime;
  /** The latest date whose occurrence is over at `at`. */
  lastOverAt(at: Temporal.ZonedDateTime): Temporal.ZonedDateTime;
  toEventDate(date: Temporal.ZonedDateTime): EventDate;
  /** Brings an instant into the form of the dates. */
  toMoment(instant: Instant): Temporal.ZonedDateTime;
}

/** @param timeZone decides when the days of an all-day event begin */
export function createSeries({ time, recurrence }: Repeating, timeZone: string): Series {
  const parse = (date: EventDate) =>
    time.allDay
      ? Temporal.PlainDate.from(date).toZonedDateTime("UTC")
      : Temporal.Instant.from(date).toZonedDateTimeISO(time.timeZone);
  const toEventDate = (date: Temporal.ZonedDateTime) =>
    time.allDay
      ? date.toPlainDate().toString()
      : date.toInstant().toString({ smallestUnit: "second" });

  const start = parse(time.allDay ? time.startsOn : time.startsAt);
  // As the standard asks, every occurrence lasts exactly as long as the first, by the clock.
  const duration = start.until(parse(time.allDay ? time.endsOn : time.endsAt), {
    largestUnit: "hours",
  });
  const excluded = new Set(recurrence?.excluded);

  return {
    start,
    explicit: [start, ...(recurrence?.additional ?? []).map(parse)],
    rules: (recurrence?.rules ?? []).flatMap((rule) => {
      try {
        return [createRule(rule, start)];
      } catch {
        return []; // Without the rule, the event still has its explicit dates.
      }
    }),
    // A calendar date excludes every occurrence on that day.
    isExcluded: (date) =>
      excluded.has(toEventDate(date)) || excluded.has(date.toPlainDate().toString()),
    endOf: (date) => date.add(duration),
    lastOverAt: (at) => at.subtract(duration),
    toEventDate,
    toMoment: (instant) => {
      const zoned = Temporal.Instant.from(instant);
      return time.allDay
        ? zoned.toZonedDateTimeISO(timeZone).toPlainDateTime().toZonedDateTime("UTC")
        : zoned.toZonedDateTimeISO(time.timeZone);
    },
  };
}
