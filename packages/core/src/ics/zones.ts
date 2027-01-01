import ICAL from "ical.js";
import { findIana, type WindowsZoneName } from "windows-iana";

/** What a `TZID` stands for at a given local time. */
export interface ResolvedZone {
  /** Accepted by `Temporal` and `Intl`: an IANA name or a fixed offset. */
  timeZone: string;
  known: boolean;
}

export type ZoneResolver = (tzid: string, local: Temporal.PlainDateTime) => ResolvedZone;

/**
 * Translates the time zone names of a feed. The rules of a zone always come from the runtime if
 * its name can be recognised, because the definitions in feeds are often shortened or outdated.
 *
 * @param definitions the `VTIMEZONE` blocks of the file, as unfolded lines
 */
export function createZoneResolver(
  definitions: readonly (readonly string[])[],
  defaultTimeZone: string,
): ZoneResolver {
  const defined = new Map<string, Definition>();
  for (const lines of definitions) {
    const definition = readDefinition(lines);
    if (definition) defined.set(definition.zone.tzid, definition);
  }
  const names = new Map<string, string | null>();

  return (tzid, local) => {
    let name = names.get(tzid);
    if (name === undefined) {
      name = recogniseName(tzid) ?? ianaName(defined.get(tzid)?.location ?? "");
      names.set(tzid, name);
    }
    if (name) return { timeZone: name, known: true };

    const zone = defined.get(tzid)?.zone;
    if (!zone) return { timeZone: defaultTimeZone, known: false };
    if (behavesLike(zone, defaultTimeZone, local))
      return { timeZone: defaultTimeZone, known: true };
    return { timeZone: formatOffset(offsetSeconds(zone, local)), known: false };
  };
}

/** The spelling of the runtime for an IANA name, or `null` if it does not know the name. */
export function ianaName(name: string): string | null {
  if (!name) return null;
  try {
    return Temporal.Instant.fromEpochMilliseconds(0).toZonedDateTimeISO(name).timeZoneId;
  } catch {
    return null;
  }
}

function recogniseName(tzid: string): string | null {
  // Some programs put a prefix before the name: /mozilla.org/20050126_1/Europe/Berlin
  const parts = tzid.split("/");
  const withoutPrefix = tzid.startsWith("/")
    ? [parts.slice(-3).join("/"), parts.slice(-2).join("/")]
    : [];
  for (const candidate of [tzid, ...withoutPrefix]) {
    const name = ianaName(candidate);
    if (name) return name;
  }
  return ianaName(findIana(tzid as WindowsZoneName)[0] ?? "");
}

interface Definition {
  zone: ICAL.Timezone;
  location: string | null;
}

function readDefinition(lines: readonly string[]): Definition | null {
  try {
    const component = new ICAL.Component(ICAL.parse(lines.join("\r\n")) as unknown[]);
    const location = component.getFirstPropertyValue("x-lic-location");
    const zone = new ICAL.Timezone(component);
    if (!zone.tzid || !component.getAllSubcomponents().every(isCheap)) return null;
    return { zone, location: typeof location === "string" ? location : null };
  } catch {
    return null;
  }
}

/**
 * ical.js lists every change of the offset up to the year in question. Rules that are more than
 * "once or a few times a year" are refused, since they could keep it busy for minutes.
 */
function isCheap(observance: ICAL.Component): boolean {
  const allowed = new Set(["freq", "interval", "bymonth", "byday", "until", "count", "wkst"]);
  return observance.getAllProperties("rrule").every((property) => {
    const rule = (property.toJSON() as [string, object, string, Record<string, unknown>])[3];
    return rule["freq"] === "YEARLY" && Object.keys(rule).every((part) => allowed.has(part));
  });
}

/** Whether both zones agree at the given time and in winter and summer of that year. */
function behavesLike(
  zone: ICAL.Timezone,
  timeZone: string,
  local: Temporal.PlainDateTime,
): boolean {
  return [local, local.with({ month: 1, day: 15 }), local.with({ month: 7, day: 15 })].every(
    (time) => time.toZonedDateTime(timeZone).offsetNanoseconds === offsetSeconds(zone, time) * 1e9,
  );
}

function offsetSeconds(zone: ICAL.Timezone, local: Temporal.PlainDateTime): number {
  const { year, month, day, hour, minute, second } = local;
  const time = { year, month, day, hour, minute, second, isDate: false };
  return zone.utcOffset(new ICAL.Time(time, ICAL.Timezone.localTimezone));
}

/** Time zones with a fixed offset have whole minutes. */
function formatOffset(seconds: number): string {
  const minutes = Math.round(Math.abs(seconds) / 60);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${seconds < 0 ? "-" : "+"}${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}
