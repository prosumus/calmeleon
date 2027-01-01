import type { Instant } from "../events/source-event.ts";

/** The time for which the dates of series are calculated: 3 months back and 18 months ahead. */
export function rollingWindow(now: Instant): { from: Instant; to: Instant } {
  const today = Temporal.Instant.from(now).toZonedDateTimeISO("UTC").startOfDay();
  const toInstant = (date: Temporal.ZonedDateTime) =>
    date.toInstant().toString({ smallestUnit: "second" });
  return {
    from: toInstant(today.subtract({ months: 3 })),
    to: toInstant(today.add({ months: 18 })),
  };
}
