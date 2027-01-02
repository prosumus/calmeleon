import type { FurtherFields } from "./further-fields.ts";

/**
 * One event as a source delivers it, after parsing and before any rule.
 *
 * Every value is plain JSON, so an event can be stored and read back without conversion.
 * Texts are trimmed; a missing or empty one is `null`. Attendees are never included.
 */
export interface SourceEvent extends FurtherFields {
  /** Identifies the event within its source, together with `recurrenceId`. */
  uid: string;
  /** Original start of the occurrence that this event replaces in the series `uid`. */
  recurrenceId: EventDate | null;
  title: string | null;
  description: string | null;
  location: string | null;
  organizer: Organizer | null;
  contact: string | null;
  categories: string[];
  url: string | null;
  status: EventStatus;
  visibility: EventVisibility;
  time: EventTime;
  /** `null` for a single event and for a replaced occurrence. */
  recurrence: Recurrence | null;
  /** The `VEVENT` as delivered, with folded lines joined and without attendees. */
  raw: string;
}

export interface Organizer {
  name: string | null;
  /** E-mail address or another URI. Not for publication. */
  address: string | null;
}

export type EventStatus = "confirmed" | "tentative" | "cancelled";

/** Only `public` events may be published. */
export type EventVisibility = "public" | "private" | "confidential";

export type EventTime = TimedEventTime | AllDayEventTime;

export interface TimedEventTime {
  allDay: false;
  startsAt: Instant;
  /** Equal to `startsAt` if the event has no duration. */
  endsAt: Instant;
  /** IANA name such as `Europe/Berlin`, `UTC`, or a fixed offset such as `+02:00`. */
  timeZone: string;
}

export interface AllDayEventTime {
  allDay: true;
  startsOn: CalendarDate;
  /** First day after the event, so a one-day event ends on the next day. */
  endsOn: CalendarDate;
}

/**
 * How a series repeats. Its rules count in the local time of the event's time zone, so that a
 * course at 18:00 stays at 18:00 when daylight saving time begins.
 */
export interface Recurrence {
  /** `RRULE` values, for example `FREQ=WEEKLY;COUNT=10`. Empty if only `additional` applies. */
  rules: string[];
  /** Starts of further occurrences (`RDATE`). */
  additional: EventDate[];
  /**
   * Starts of cancelled occurrences (`EXDATE`). A calendar date in a timed series cancels every
   * occurrence on that day in the event's time zone.
   */
  excluded: EventDate[];
}

/** An `Instant` for timed events, a `CalendarDate` for all-day events. */
export type EventDate = string;

/** UTC in whole seconds: `2027-01-31T17:00:00Z`. Sorts correctly as text. */
export type Instant = string;

/** A day without time or time zone: `2027-01-31`. */
export type CalendarDate = string;
