import { NO_FURTHER_FIELDS, type SourceEvent } from "@calmeleon/core";

/** A delivered event with the given differences. */
export function sourceEvent(changes: Partial<SourceEvent> = {}): SourceEvent {
  return {
    uid: "concert@example.org",
    recurrenceId: null,
    title: "Concert",
    description: null,
    location: "Town hall",
    organizer: { name: "Music school", address: "mailto:music@example.org" },
    contact: null,
    categories: ["Music", "Jazz"],
    url: null,
    status: "confirmed",
    visibility: "public",
    time: {
      allDay: false,
      startsAt: "2027-03-28T17:00:00Z",
      endsAt: "2027-03-28T19:00:00Z",
      timeZone: "Europe/Berlin",
    },
    recurrence: { rules: ["FREQ=WEEKLY;COUNT=10"], additional: [], excluded: [] },
    ...NO_FURTHER_FIELDS,
    raw: "BEGIN:VEVENT\r\nUID:concert@example.org\r\nEND:VEVENT",
    ...changes,
  };
}
