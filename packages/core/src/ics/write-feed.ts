import ICAL from "ical.js";

import type {
  EventDate,
  EventStatus,
  EventTime,
  Instant,
  Recurrence,
} from "../events/source-event.ts";
import type { Position } from "../places/address.ts";
import { expandSeries } from "../series/expand-series.ts";
import { createRule, localUntilToUtc } from "../series/rule.ts";
import { zoneDefinition } from "./zone-definition.ts";

/** An event as subscribers get it. Only what may be published belongs in here. */
export interface FeedEvent {
  /** The same in every feed. A changed occurrence has the `uid` of its series. */
  uid: string;
  /** Original start of the occurrence that this event replaces. */
  recurrenceId: EventDate | null;
  title: string | null;
  description: string | null;
  location: string | null;
  /** Where the place is, if that is known. */
  position: Position | null;
  /** Link to the place on a map. */
  mapUrl: string | null;
  /** An `http` or `https` address. */
  url: string | null;
  organizerName: string | null;
  categories: readonly string[];
  /** Path of the unit, such as `example-org/music`. */
  unit: string | null;
  status: EventStatus;
  time: EventTime;
  recurrence: Recurrence | null;
  changedAt: Instant;
}

/** A single event, or a series with its changed occurrences. */
export interface FeedSeries {
  /** `null` if the feed has only changed occurrences of the series. */
  event: FeedEvent | null;
  changes: readonly FeedEvent[];
  /** Original starts that the series leaves out without a replacement in this feed. */
  hidden: readonly EventDate[];
}

// ical.js does not count the space that begins a continued line, and the limit is 75 bytes.
ICAL.foldLength = 74;

/** How often calendar programs should look for changes, in the two forms they know. */
const REFRESH = ["REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H"];

/**
 * Writes an ICS file. The same input gives the same text, so that an unchanged feed can be
 * recognised.
 */
export function writeFeed(name: string, series: Iterable<FeedSeries>): string {
  const calendar = new ICAL.Component("vcalendar");
  calendar.addPropertyWithValue("version", "2.0");
  calendar.addPropertyWithValue("prodid", "-//calmeleon//calmeleon//EN");
  calendar.addPropertyWithValue("method", "PUBLISH");
  // ical.js does not know that this is a text, and would not escape it.
  addLine(
    calendar,
    `X-WR-CALNAME:${cleanText(name)
      .replace(/[\\;,]/g, "\\$&")
      .replace(/\n/g, " ")}`,
  );
  for (const line of REFRESH) addLine(calendar, line);

  const zones = new Map<string, string | null>();
  const tzidOf: TzidOf = (timeZone) => {
    let tzid = zones.get(timeZone);
    if (tzid === undefined) {
      const definition = zoneDefinition(timeZone);
      tzid = definition?.tzid ?? null;
      // Two names of one zone share their definition.
      if (definition && ![...zones.values()].includes(tzid)) {
        calendar.addSubcomponent(definition.component);
      }
      zones.set(timeZone, tzid);
    }
    return tzid;
  };

  const events: ICAL.Component[] = [];
  for (const { event, changes, hidden } of series) {
    if (event) events.push(toComponent(event, event.time, hidden, tzidOf));
    for (const change of changes) {
      events.push(toComponent(change, (event ?? change).time, [], tzidOf));
    }
  }
  // After the time zones, because some programs read the file only once from top to bottom.
  for (const event of events) calendar.addSubcomponent(event);
  return `${calendar.toString()}\r\n`;
}

/** The name of a zone within this file, or `null` if its times have to be written in UTC. */
type TzidOf = (timeZone: string) => string | null;

/** @param seriesTime decides in which zone original starts are written */
function toComponent(
  event: FeedEvent,
  seriesTime: EventTime,
  hidden: readonly EventDate[],
  tzidOf: TzidOf,
): ICAL.Component {
  const component = new ICAL.Component("vevent");
  const addText = (property: string, value: string | null) => {
    if (value !== null) component.addPropertyWithValue(property, cleanText(value));
  };
  const addDates = (property: string, dates: readonly EventDate[], time = event.time) => {
    for (const date of dates) addDate(component, property, date, time, tzidOf);
  };
  const { time, recurrence } = event;

  component.addPropertyWithValue("uid", event.uid);
  component.addPropertyWithValue("dtstamp", utcTime(event.changedAt));
  component.addPropertyWithValue("last-modified", utcTime(event.changedAt));
  if (event.recurrenceId !== null) addDates("recurrence-id", [event.recurrenceId], seriesTime);
  addDates("dtstart", [time.allDay ? time.startsOn : time.startsAt]);
  const end = time.allDay ? time.endsOn : time.endsAt;
  if (time.allDay || end !== time.startsAt) addDates("dtend", [end]);

  if (recurrence) {
    for (const rule of usableRules(recurrence.rules, time)) addLine(component, `RRULE:${rule}`);
    addDates("rdate", recurrence.additional);
  }
  addDates("exdate", excludedDates(event, hidden));

  addText("summary", event.title);
  // Few programs show the link of a place, so it is in the text as well.
  addText("description", [event.description, event.mapUrl].filter(Boolean).join("\n\n") || null);
  if (event.location !== null) {
    const location = new ICAL.Property("location");
    if (event.mapUrl !== null) location.setParameter("altrep", event.mapUrl);
    location.setValue(cleanText(event.location));
    component.addProperty(location);
  }
  if (event.position) {
    // ical.js writes the two numbers as one text.
    addLine(component, `GEO:${event.position.latitude};${event.position.longitude}`);
  }
  if (event.url !== null) component.addPropertyWithValue("url", event.url);
  if (event.organizerName !== null) {
    // The standard wants an address. This is what other programs write when there is none.
    const organizer = new ICAL.Property("organizer");
    organizer.setParameter("cn", cleanText(event.organizerName).replace(/["\n]/g, " "));
    organizer.setValue("invalid:nomail");
    component.addProperty(organizer);
  }
  const categories = new Set([...event.categories, ...(event.unit === null ? [] : [event.unit])]);
  if (categories.size > 0) {
    const property = new ICAL.Property("categories");
    property.setValues([...categories].map(cleanText));
    component.addProperty(property);
  }
  if (event.unit !== null) addLine(component, `X-CALMELEON-UNIT:${event.unit}`);
  component.addPropertyWithValue("status", event.status.toUpperCase());
  return component;
}

const addLine = (component: ICAL.Component, line: string) =>
  component.addProperty(ICAL.Property.fromString(line));

/** Control characters are not allowed in ICS and make some programs refuse the whole file. */
const cleanText = (text: string) =>
  text
    .replace(/\r\n?/g, "\n")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");

const utcTime = (instant: Instant) => ICAL.Time.fromDateTimeString(instant);

function addDate(
  component: ICAL.Component,
  name: string,
  date: EventDate,
  time: EventTime,
  tzidOf: TzidOf,
): void {
  const property = new ICAL.Property(name);
  const tzid = time.allDay ? null : tzidOf(time.timeZone);
  if (!date.includes("T")) {
    property.resetType("date");
    property.setValue(ICAL.Time.fromDateString(date));
  } else if (time.allDay || tzid === null) {
    property.setValue(utcTime(date));
  } else {
    const local = Temporal.Instant.from(date)
      .toZonedDateTimeISO(time.timeZone)
      .toPlainDateTime()
      .toString({ smallestUnit: "second" });
    property.setParameter("tzid", tzid);
    property.setValue(ICAL.Time.fromDateTimeString(local));
  }
  component.addProperty(property);
}

/**
 * The rules that also count here, see `createSeries`. Rules by the minute or second are left out:
 * hardly any program knows them, and they could stop one that does.
 */
function usableRules(rules: readonly string[], time: EventTime): string[] {
  const start = time.allDay
    ? Temporal.PlainDate.from(time.startsOn).toZonedDateTime("UTC")
    : Temporal.Instant.from(time.startsAt).toZonedDateTimeISO(time.timeZone);
  return rules.flatMap((rule) => {
    if (/\bFREQ=(SECOND|MINUTE)LY\b/i.test(rule)) return [];
    try {
      createRule(rule, start);
      // The end of a series has to be written like its start.
      const written = time.allDay
        ? rule.replace(/(\bUNTIL=\d{8})T\d{6}Z?/i, "$1")
        : localUntilToUtc(rule, time.timeZone);
      ICAL.Recur.fromString(written);
      return [written];
    } catch {
      return [];
    }
  });
}

/** The left out starts, each as the exact start that programs compare with. */
function excludedDates({ time, recurrence }: FeedEvent, hidden: readonly EventDate[]): EventDate[] {
  if (!recurrence) return [];
  const dates = [...recurrence.excluded, ...hidden].flatMap((date) => {
    if (time.allDay || date.includes("T")) return [date];
    // A day leaves out everything that starts on it.
    const day = Temporal.PlainDate.from(date);
    const startOf = (at: Temporal.PlainDate) =>
      at.toZonedDateTime(time.timeZone).toInstant().toString({ smallestUnit: "second" });
    const window = { from: startOf(day), to: startOf(day.add({ days: 1 })) };
    const all = { time, recurrence: { ...recurrence, excluded: [] } };
    return expandSeries(all, window).filter((start) => start >= window.from);
  });
  return [...new Set(dates)].toSorted();
}
