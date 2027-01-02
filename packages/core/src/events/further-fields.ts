import type { Position } from "../places/address.ts";

/**
 * What some feeds say beyond the standard properties. Missing values are `null`. E-mail addresses
 * and phone numbers are not for publication.
 */
export interface FurtherFields {
  /** What else is known about `organizer`. */
  organizerDetails: OrganizerDetails;
  /** In the order of the feed. */
  coOrganizers: CoOrganizer[];
  /** What else is known about `location`. */
  locationDetails: LocationDetails;
  position: EventPosition | null;
  /**
   * The texts of all other properties, by their names in capitals. Without those that have a field
   * of their own and those in `UNAVAILABLE_PROPERTIES`.
   */
  properties: Record<string, string[]>;
}

export interface OrganizerDetails {
  shortName: string | null;
  uid: string | null;
  email: string | null;
  phone: string | null;
  /** As delivered. Only `http` and `https` may become a link. */
  url: string | null;
}

export interface CoOrganizer extends OrganizerDetails {
  name: string | null;
}

export interface LocationDetails {
  shortName: string | null;
  uid: string | null;
  address: string | null;
}

export interface EventPosition extends Position {
  /**
   * As delivered, in capitals: `EXACT` is the address of the place, `CITY` the centre of its
   * town, `ORGANIZER` the organiser. `null` if the feed does not say it.
   */
  accuracy: string | null;
}

/** Of an event whose feed has only standard properties. */
export const NO_FURTHER_FIELDS: FurtherFields = {
  organizerDetails: { shortName: null, uid: null, email: null, phone: null, url: null },
  coOrganizers: [],
  locationDetails: { shortName: null, uid: null, address: null },
  position: null,
  properties: {},
};

/**
 * Properties that are never kept under their own names: participants, files, what identifies the
 * event or says when it takes place, and what many servers change at every request.
 */
export const UNAVAILABLE_PROPERTIES: ReadonlySet<string> = new Set([
  "ATTACH",
  "ATTENDEE",
  "BEGIN",
  "CREATED",
  "DTEND",
  "DTSTAMP",
  "DTSTART",
  "DURATION",
  "END",
  "EXDATE",
  "EXRULE",
  "LAST-MODIFIED",
  "RDATE",
  "RECURRENCE-ID",
  "RRULE",
  "SEQUENCE",
  "UID",
]);

/** The name of an ICS property, in any case. */
export const PROPERTY_NAME = /^[a-z0-9-]{1,100}$/i;
