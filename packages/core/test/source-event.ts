import { NO_FURTHER_FIELDS } from "../src/events/further-fields.ts";
import type { SourceEvent } from "../src/events/source-event.ts";

/** An event with the given differences; everything optional is missing. */
export function sourceEvent(changes: Partial<SourceEvent> = {}): SourceEvent {
  return {
    uid: "event@example.org",
    recurrenceId: null,
    title: "Concert",
    description: null,
    location: null,
    organizer: null,
    contact: null,
    categories: [],
    url: null,
    status: "confirmed",
    visibility: "public",
    time: { allDay: true, startsOn: "2027-01-14", endsOn: "2027-01-15" },
    recurrence: null,
    ...NO_FURTHER_FIELDS,
    raw: "BEGIN:VEVENT\r\nEND:VEVENT",
    ...changes,
  };
}
