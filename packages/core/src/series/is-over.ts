import type { EventDate, Instant, SourceEvent } from "../events/source-event.ts";
import { createRule } from "./rule.ts";

/** So many dates in a row may be excluded; after that the series counts as going on. */
const MAX_SKIPPED = 500;

/**
 * Tells whether an event lies entirely in the past. A series is over when its last date is.
 *
 * @param timeZone decides when an all-day event ends
 */
export function isOver(
  { time, recurrence }: Pick<SourceEvent, "time" | "recurrence">,
  now: Instant,
  timeZone: string,
): boolean {
  const zone = time.allDay ? timeZone : time.timeZone;
  const toZoned = (date: EventDate) =>
    time.allDay
      ? Temporal.PlainDate.from(date).toZonedDateTime(zone)
      : Temporal.Instant.from(date).toZonedDateTimeISO(zone);

  const start = toZoned(time.allDay ? time.startsOn : time.startsAt);
  const end = toZoned(time.allDay ? time.endsOn : time.endsAt);
  const duration = time.allDay
    ? start.until(end, { largestUnit: "days" })
    : start.until(end, { largestUnit: "hours" });

  const at = Temporal.Instant.from(now).toZonedDateTimeISO(zone);
  const isPast = (date: Temporal.ZonedDateTime) =>
    Temporal.ZonedDateTime.compare(date.add(duration), at) <= 0;
  if (!recurrence) return isPast(start);

  const { rules, additional, excluded } = recurrence;
  const excludedDates = new Set(excluded);
  const isExcluded = (date: Temporal.ZonedDateTime) =>
    excludedDates.has(date.toPlainDate().toString()) ||
    excludedDates.has(date.toInstant().toString({ smallestUnit: "second" }));
  const isAhead = (date: Temporal.ZonedDateTime) => !isPast(date) && !isExcluded(date);
  if (isAhead(start) || additional.some((date) => isAhead(toZoned(date)))) return false;

  return rules.every((text) => {
    try {
      const rule = createRule(text, start);
      let date = rule.next(at.subtract(duration));
      for (let skipped = 0; date && !isAhead(date) && skipped < MAX_SKIPPED; skipped++) {
        date = rule.next(date);
      }
      return date === null;
    } catch {
      return true; // An unusable rule adds no dates.
    }
  });
}
