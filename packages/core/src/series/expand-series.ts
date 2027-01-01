import type { EventDate, Instant } from "../events/source-event.ts";
import { DEFAULT_TIME_ZONE } from "../time-zone.ts";
import { createSeries, type Repeating } from "./series.ts";

/** Upper limit for the dates of one event; enough for three a day in the window of 21 months. */
export const MAX_DATES = 2_000;

export interface SeriesWindow {
  from: Instant;
  /** Exclusive. */
  to: Instant;
  /** Decides when the days of an all-day event begin. */
  timeZone?: string;
}

/**
 * Lists when an event takes place within a window, in order: its start, the dates of its rules and
 * the additional ones, without the excluded ones. Also contains a date before the window whose
 * occurrence has not ended when the window begins.
 *
 * Never throws. A rule that is not valid or would take too long adds no dates, and after
 * `MAX_DATES` the list ends.
 */
export function expandSeries(
  event: Repeating,
  { from, to, timeZone = DEFAULT_TIME_ZONE }: SeriesWindow,
): EventDate[] {
  const series = createSeries(event, timeZone);
  const begin = series.toMoment(from);
  const end = series.toMoment(to);

  const generated = series.rules.flatMap((rule) => {
    try {
      return rule.between(series.lastOverAt(begin), end, true);
    } catch {
      return [];
    }
  });
  const dates = [...series.explicit, ...generated].filter(
    (date) =>
      isBefore(date, end) &&
      (!isBefore(date, begin) || isBefore(begin, series.endOf(date))) &&
      !series.isExcluded(date),
  );
  // Both forms of a date sort correctly as text.
  return [...new Set(dates.map((date) => series.toEventDate(date)))].sort().slice(0, MAX_DATES);
}

const isBefore = (a: Temporal.ZonedDateTime, b: Temporal.ZonedDateTime) =>
  Temporal.ZonedDateTime.compare(a, b) < 0;
