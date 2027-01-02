import ICAL from "ical.js";

import type {
  EventDate,
  EventStatus,
  EventTime,
  EventVisibility,
  Instant,
  Organizer,
  Recurrence,
  SourceEvent,
} from "../events/source-event.ts";
import { readFurtherFields } from "./further-properties.ts";
import type { FeedProblemCode } from "./parsed-feed.ts";
import type { ZoneResolver } from "./zones.ts";

/** Starts the identifiers made for events without a `UID`. */
export const MISSING_UID_PREFIX = "missing-uid:";

/** Identifiers are database keys, whose size is limited. The standard recommends 255 bytes. */
const MAX_UID_LENGTH = 500;

export interface EventContext {
  resolveZone: ZoneResolver;
  /** For times without a time zone. */
  defaultTimeZone: string;
}

export interface ParsedEvent {
  event: SourceEvent;
  problems: FeedProblemCode[];
  /** Tells which of two events with the same identity is newer. */
  revision: { sequence: number; changedAt: string };
}

/**
 * Reads one `VEVENT`.
 *
 * @param lines the unfolded lines from `BEGIN` to `END`
 * @throws if the event is not valid or has no usable start
 */
export function parseEvent(lines: readonly string[], context: EventContext): ParsedEvent {
  // Attendees are personal data that is not needed, so they go before anything else happens.
  const raw = lines.filter((line) => !/^ATTENDEE[;:]/i.test(line)).join("\r\n");
  const component = new ICAL.Component(ICAL.parse(raw) as unknown[]);
  const problems = new Set<FeedProblemCode>();
  const dates = createDateReader(context, problems);

  const startProperty = component.getFirstProperty("dtstart");
  if (!startProperty) throw new Error("The event has no start");
  const start = dates.read(startProperty);
  const time = readTime(component, start, dates, problems);

  const title = readText(component, "summary");
  let uid = readText(component, "uid");
  if (!uid) {
    problems.add("missing-uid");
    const start = time.allDay ? time.startsOn : time.startsAt;
    uid = `${MISSING_UID_PREFIX}${start}:${title ?? ""}`.slice(0, MAX_UID_LENGTH);
  }
  if (uid.length > MAX_UID_LENGTH) throw new Error("The identifier is too long");

  const recurrenceIdProperty = component.getFirstProperty("recurrence-id");
  if (recurrenceIdProperty?.getFirstParameter("range")) problems.add("ignored-range");

  return {
    event: {
      uid,
      recurrenceId: recurrenceIdProperty ? toEventDate(dates.read(recurrenceIdProperty)) : null,
      title,
      description: readText(component, "description"),
      location: readText(component, "location"),
      organizer: readOrganizer(component),
      contact: readText(component, "contact"),
      categories: readCategories(component),
      url: readText(component, "url"),
      status: readStatus(component),
      visibility: readVisibility(component),
      time,
      recurrence: recurrenceIdProperty ? null : readRecurrence(component, start, dates),
      ...readFurtherFields(component),
      raw,
    },
    problems: [...problems],
    revision: {
      sequence: Number(component.getFirstPropertyValue("sequence") ?? 0),
      changedAt:
        ["last-modified", "dtstamp"]
          .flatMap((name) => component.getAllProperties(name))
          .map((property) => String(property.getFirstValue()))
          .sort()
          .at(-1) ?? "",
    },
  };
}

/** A day, or a point in time together with its time zone. */
type Moment = Temporal.PlainDate | Temporal.ZonedDateTime;

interface DateReader {
  read(property: ICAL.Property): Moment;
  /** For properties that can have several values. Of a period, only the start is read. */
  readAll(property: ICAL.Property): Moment[];
}

function createDateReader(
  { resolveZone, defaultTimeZone }: EventContext,
  problems: Set<FeedProblemCode>,
): DateReader {
  const readAll = (property: ICAL.Property) => {
    // jCal holds dates as ISO 8601 text, which Temporal checks more strictly than ical.js.
    const [, , , ...values] = property.toJSON() as [string, object, string, ...unknown[]];
    const tzid = property.getFirstParameter("tzid");

    return values.map((value): Moment => {
      if (Array.isArray(value)) problems.add("ignored-duration");
      // Many programs forget VALUE=DATE for a day. ical.js then returns an empty time.
      const text = String(Array.isArray(value) ? value[0] : value).replace(/T::$/, "");
      if (!text.includes("T")) return Temporal.PlainDate.from(text);
      if (text.endsWith("Z")) return Temporal.Instant.from(text).toZonedDateTimeISO("UTC");

      const local = Temporal.PlainDateTime.from(text);
      if (!tzid) return local.toZonedDateTime(defaultTimeZone);
      const zone = resolveZone(tzid, local);
      if (!zone.known) problems.add("unknown-time-zone");
      return local.toZonedDateTime(zone.timeZone);
    });
  };
  return {
    readAll,
    read(property) {
      const [first] = readAll(property);
      if (!first) throw new Error("The date is missing");
      return first;
    },
  };
}

function readTime(
  component: ICAL.Component,
  start: Moment,
  dates: DateReader,
  problems: Set<FeedProblemCode>,
): EventTime {
  const end = readEnd(component, start, dates);

  if (start instanceof Temporal.PlainDate) {
    const nextDay = start.add({ days: 1 });
    let endsOn = nextDay;
    if (end instanceof Temporal.PlainDate) {
      // Many programs write the last day instead of the day after, at least for a single day.
      if (Temporal.PlainDate.compare(end, start) > 0) endsOn = end;
      else if (!end.equals(start)) problems.add("invalid-end");
    } else if (end) {
      problems.add("invalid-end");
    }
    return { allDay: true, startsOn: start.toString(), endsOn: endsOn.toString() };
  }

  let endsAt = start;
  if (end instanceof Temporal.ZonedDateTime && Temporal.ZonedDateTime.compare(end, start) >= 0) {
    endsAt = end;
  } else if (end) {
    problems.add("invalid-end");
  }
  return {
    allDay: false,
    startsAt: toInstant(start),
    endsAt: toInstant(endsAt),
    timeZone: start.timeZoneId,
  };
}

function readEnd(component: ICAL.Component, start: Moment, dates: DateReader): Moment | null {
  const end = component.getFirstProperty("dtend");
  if (end) return dates.read(end);
  const duration = component.getFirstPropertyValue("duration");
  // Days count by the calendar and hours by the clock, in ICS as in Temporal.
  return duration ? start.add(Temporal.Duration.from(String(duration))) : null;
}

function readRecurrence(
  component: ICAL.Component,
  start: Moment,
  dates: DateReader,
): Recurrence | null {
  const rules = component.getAllProperties("rrule").map((rule) => String(rule.getFirstValue()));
  const allDates = (name: string) =>
    component.getAllProperties(name).flatMap((property) => dates.readAll(property));

  const additional = allDates("rdate").map((date) => {
    if (start instanceof Temporal.PlainDate) return toDate(date);
    return date instanceof Temporal.PlainDate
      ? date.toZonedDateTime({ timeZone: start.timeZoneId, plainTime: start.toPlainTime() })
      : date;
  });
  if (rules.length === 0 && additional.length === 0) return null;

  const excluded = allDates("exdate").map((date) =>
    start instanceof Temporal.PlainDate ? toDate(date) : date,
  );
  return { rules, additional: unique(additional), excluded: unique(excluded) };
}

const toDate = (moment: Moment) =>
  moment instanceof Temporal.PlainDate ? moment : moment.toPlainDate();

const toInstant = (moment: Temporal.ZonedDateTime): Instant =>
  moment.toInstant().toString({ smallestUnit: "second" });

const toEventDate = (moment: Moment): EventDate =>
  moment instanceof Temporal.PlainDate ? moment.toString() : toInstant(moment);

const unique = (moments: Moment[]) => [...new Set(moments.map(toEventDate))].sort();

function readText(component: ICAL.Component, name: string): string | null {
  const value = component.getFirstPropertyValue(name);
  return value === null ? null : String(value).trim() || null;
}

function readCategories(component: ICAL.Component): string[] {
  const values = component
    .getAllProperties("categories")
    .flatMap((property) => property.getValues() as unknown[]);
  return [...new Set(values.map((value) => String(value).trim()).filter(Boolean))];
}

function readOrganizer(component: ICAL.Component): Organizer | null {
  const commonName = component.getFirstProperty("organizer")?.getFirstParameter("cn");
  const name = commonName?.trim() || null;
  const value = readText(component, "organizer")
    ?.replace(/^mailto:/i, "")
    .trim();
  // Programs write "invalid:nomail" when they have a name but no address.
  const address = value && !/^invalid:/i.test(value) ? value : null;
  return name || address ? { name, address } : null;
}

function readStatus(component: ICAL.Component): EventStatus {
  const status = readText(component, "status")?.toLowerCase();
  return status === "tentative" || status === "cancelled" ? status : "confirmed";
}

/** The standard asks to treat unknown values as private. */
function readVisibility(component: ICAL.Component): EventVisibility {
  const visibility = readText(component, "class")?.toLowerCase() ?? "public";
  return visibility === "public" || visibility === "confidential" ? visibility : "private";
}
