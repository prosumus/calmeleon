import type { EventTime } from "@calmeleon/core";

/** Which message under `admin.areas.duplicates.event` shows the time, and its values. */
export function eventTimes(time: EventTime): {
  key: "allDay" | "allDays" | "timed";
  start: Date;
  end: Date;
} {
  if (!time.allDay) {
    return { key: "timed", start: new Date(time.startsAt), end: new Date(time.endsAt) };
  }
  // Noon in UTC is the same day in every European time zone.
  const noon = (day: Temporal.PlainDate) => new Date(`${day.toString()}T12:00:00Z`);
  const first = Temporal.PlainDate.from(time.startsOn);
  const last = Temporal.PlainDate.from(time.endsOn).subtract({ days: 1 });
  const key = Temporal.PlainDate.compare(first, last) < 0 ? "allDays" : "allDay";
  return { key, start: noon(first), end: noon(last) };
}
