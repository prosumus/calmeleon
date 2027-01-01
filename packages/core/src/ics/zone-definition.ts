import ICAL from "ical.js";
import { tzlib_get_ical_block, tzlib_get_timezones } from "timezones-ical-library";

const known = new Set(tzlib_get_timezones());

/** The `VTIMEZONE` that calendar programs need to understand a `TZID`. */
export interface ZoneDefinition {
  tzid: string;
  component: ICAL.Component;
}

/**
 * @param timeZone an IANA name or a fixed offset such as `+02:00`
 * @returns `null` if the zone needs no definition (UTC) or is not known; write UTC then
 */
export function zoneDefinition(timeZone: string): ZoneDefinition | null {
  const block = /^[+-]\d\d:\d\d$/.test(timeZone)
    ? fixedOffset(timeZone.replace(":", ""))
    : timeZone !== "UTC" && known.has(timeZone)
      ? tzlib_get_ical_block(timeZone)[0]
      : undefined;
  if (!block) return null;
  const component = ICAL.Component.fromString(block);
  return { tzid: String(component.getFirstPropertyValue("tzid")), component };
}

const fixedOffset = (offset: string) =>
  [
    "BEGIN:VTIMEZONE",
    `TZID:UTC${offset}`,
    "BEGIN:STANDARD",
    "DTSTART:19700101T000000",
    `TZOFFSETFROM:${offset}`,
    `TZOFFSETTO:${offset}`,
    "END:STANDARD",
    "END:VTIMEZONE",
  ].join("\r\n");
