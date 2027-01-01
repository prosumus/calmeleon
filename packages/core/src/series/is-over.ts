import type { Instant } from "../events/source-event.ts";
import { createSeries, type Repeating } from "./series.ts";

/** So many dates in a row may be excluded; after that the series counts as going on. */
const MAX_SKIPPED = 500;

/**
 * Tells whether an event lies entirely in the past. A series is over when its last date is.
 *
 * @param timeZone decides when an all-day event ends
 */
export function isOver(event: Repeating, now: Instant, timeZone: string): boolean {
  const series = createSeries(event, timeZone);
  const at = series.toMoment(now);
  const isAhead = (date: Temporal.ZonedDateTime) =>
    Temporal.ZonedDateTime.compare(series.endOf(date), at) > 0 && !series.isExcluded(date);

  if (series.explicit.some(isAhead)) return false;
  return series.rules.every((rule) => {
    try {
      let date = rule.next(series.lastOverAt(at));
      for (let skipped = 0; date && !isAhead(date) && skipped < MAX_SKIPPED; skipped++) {
        date = rule.next(date);
      }
      return date === null;
    } catch {
      return true; // A rule beyond the limits adds no dates.
    }
  });
}
