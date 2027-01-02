import { NO_FURTHER_FIELDS, type SourceEvent } from "@calmeleon/core";

/** An event that lasts one whole day. */
export const testEvent = (
  title: string,
  day: string,
  changes: Partial<SourceEvent> = {},
): SourceEvent => ({
  uid: title,
  recurrenceId: null,
  title,
  description: null,
  location: null,
  organizer: null,
  contact: null,
  categories: [],
  url: null,
  status: "confirmed",
  visibility: "public",
  time: {
    allDay: true,
    startsOn: day,
    endsOn: Temporal.PlainDate.from(day).add({ days: 1 }).toString(),
  },
  recurrence: null,
  ...NO_FURTHER_FIELDS,
  raw: "",
  ...changes,
});
