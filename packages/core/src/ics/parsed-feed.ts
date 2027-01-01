import type { SourceEvent } from "../events/source-event.ts";

export interface ParsedFeed {
  /** Name the calendar gives itself. */
  name: string | null;
  /** In the order of the file. `uid` and `recurrenceId` together are unique. */
  events: SourceEvent[];
  problems: FeedProblem[];
}

/** Something in the file that did not stop the import but that an editor may want to know. */
export interface FeedProblem {
  code: FeedProblemCode;
  /** Position of the event in the file, counted from 1. */
  position: number;
  /** `null` if the event has none. */
  uid: string | null;
  /**
   * The event is missing from `events`. It is still in the feed, so an earlier version of it
   * must not be treated as removed.
   */
  skipped: boolean;
}

export type FeedProblemCode =
  /** The event is not valid ICS or has no usable start. Skipped. */
  | "invalid-event"
  /** Another event has the same `UID` and `RECURRENCE-ID` and is newer. Skipped. */
  | "duplicate"
  /** An identifier was made from start and title. */
  | "missing-uid"
  /** The time zone is not known. The default applies, or the fixed offset the file gives. */
  | "unknown-time-zone"
  /** The end is before the start or of another kind, and was ignored. */
  | "invalid-end"
  /** An additional date has its own duration, which was ignored. */
  | "ignored-duration"
  /** A change to "this and all following" occurrences was applied to one of them only. */
  | "ignored-range";

export type FeedFormatErrorCode =
  | "not-a-calendar"
  /** The end of the file is missing. */
  | "truncated"
  /** The file has events, but not one could be read. */
  | "no-valid-event";

/** The file as a whole cannot be used. Nothing may be changed or removed because of it. */
export class FeedFormatError extends Error {
  override readonly name = "FeedFormatError";
  readonly code: FeedFormatErrorCode;

  constructor(code: FeedFormatErrorCode) {
    super(`The ICS file cannot be used: ${code}`);
    this.code = code;
  }
}
