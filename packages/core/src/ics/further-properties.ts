import type ICAL from "ical.js";

import {
  type CoOrganizer,
  type EventPosition,
  type FurtherFields,
  PROPERTY_NAME,
  UNAVAILABLE_PROPERTIES,
} from "../events/further-fields.ts";

const STANDARD = [
  "CATEGORIES",
  "CONTACT",
  "DESCRIPTION",
  "LOCATION",
  "ORGANIZER",
  "SUMMARY",
  "URL",
];
const CO_ORGANIZER = "X-CO-ORGANIZER";
const coOrganizerDetails = {
  shortName: `${CO_ORGANIZER}-SHORT`,
  uid: `${CO_ORGANIZER}-UID`,
  email: `${CO_ORGANIZER}-EMAIL`,
  phone: `${CO_ORGANIZER}-PHONE`,
  url: `${CO_ORGANIZER}-URL`,
} as const;
type Detail = keyof typeof coOrganizerDetails;
const details = Object.keys(coOrganizerDetails) as Detail[];

/** Properties whose values are in a field of the event. */
const withOwnField = new Set([
  ...STANDARD,
  "X-ORGANIZER-SHORT",
  "X-ORGANIZER-UID",
  "X-ORGANIZER-EMAIL",
  "X-ORGANIZER-PHONE",
  "X-ORGANIZER-URL",
  CO_ORGANIZER,
  ...Object.values(coOrganizerDetails),
  "X-LOCATION-SHORT",
  "X-LOCATION-UID",
  "X-LOCATION-ADDRESS",
  "GEO",
  "X-GEO-ACCURACY",
]);

/** Reads what goes beyond the usual properties. Whatever is wrong in there never stops an event. */
export function readFurtherFields(component: ICAL.Component): FurtherFields {
  const all = component.getAllProperties().map((property) => ({
    name: property.name.toUpperCase(),
    property,
  }));
  const first = (name: string) => {
    for (const each of all) {
      const [text] = each.name === name ? textsOf(each.property) : [];
      if (text !== undefined) return text;
    }
    return null;
  };

  const properties = new Map<string, string[]>();
  for (const { name, property } of all) {
    if (withOwnField.has(name) || UNAVAILABLE_PROPERTIES.has(name) || !PROPERTY_NAME.test(name)) {
      continue;
    }
    const texts = textsOf(property);
    if (texts.length > 0) properties.set(name, [...(properties.get(name) ?? []), ...texts]);
  }

  return {
    organizerDetails: {
      shortName: first("X-ORGANIZER-SHORT"),
      uid: first("X-ORGANIZER-UID"),
      email: withoutScheme(first("X-ORGANIZER-EMAIL")),
      phone: withoutScheme(first("X-ORGANIZER-PHONE")),
      url: first("X-ORGANIZER-URL"),
    },
    coOrganizers: readCoOrganizers(all),
    locationDetails: {
      shortName: first("X-LOCATION-SHORT"),
      uid: first("X-LOCATION-UID"),
      address: first("X-LOCATION-ADDRESS"),
    },
    position: readPosition(component, first("X-GEO-ACCURACY")),
    properties: Object.fromEntries(properties),
  };
}

/** The values as texts, without empty ones. */
function textsOf(property: ICAL.Property): string[] {
  const [, , type, ...values] = property.toJSON() as [string, object, string, ...unknown[]];
  return values
    .flat()
    .map((value) => {
      const text = String(value);
      // ical.js knows no type for these and leaves them as they are in the file.
      return (type === "unknown" ? unescape(text) : text).trim();
    })
    .filter((text) => text !== "");
}

const unescape = (text: string) =>
  text.replace(/\\([\\;,nN])/g, (_, character: string) =>
    character.toLowerCase() === "n" ? "\n" : character,
  );

const withoutScheme = (text: string | null) =>
  text?.replace(/^(?:mailto|tel):/i, "").trim() || null;

interface NamedProperty {
  name: string;
  property: ICAL.Property;
}

/**
 * ICS has no way to say which properties belong together. Two orders leave no doubt: each
 * co-organiser with its details behind it, or all names and then, for each detail, one for every
 * name. In any other order, details that could belong to somebody else are left out.
 */
function readCoOrganizers(all: readonly NamedProperty[]): CoOrganizer[] {
  const names: (string | null)[] = [];
  const found = new Map<Detail, { owner: number; text: string | null }[]>(
    details.map((detail) => [detail, []]),
  );
  for (const { name, property } of all) {
    if (name === CO_ORGANIZER) names.push(readName(property));
    const detail = details.find((each) => coOrganizerDetails[each] === name);
    if (!detail) continue;
    const text = withoutScheme(textsOf(property).join(", "));
    found.get(detail)!.push({ owner: names.length - 1, text });
  }

  const isGrouped = [...found.values()].every(
    (entries) =>
      entries.every(({ owner }) => owner >= 0) &&
      new Set(entries.map(({ owner }) => owner)).size === entries.length,
  );
  const detailOf = (detail: Detail, index: number) => {
    const entries = found.get(detail)!;
    if (isGrouped) return entries.find(({ owner }) => owner === index)?.text ?? null;
    return entries.length === names.length ? entries[index]!.text : null;
  };
  return names
    .map((name, index) => ({
      name,
      shortName: detailOf("shortName", index),
      uid: detailOf("uid", index),
      email: detailOf("email", index),
      phone: detailOf("phone", index),
      url: detailOf("url", index),
    }))
    .filter((organizer) => Object.values(organizer).some((value) => value !== null));
}

/** The name is the value, or the `CN` if it is written like `ORGANIZER`. */
function readName(property: ICAL.Property): string | null {
  const commonName = property.getFirstParameter("cn") as string | undefined;
  if (commonName?.trim()) return commonName.trim();
  const text = textsOf(property).join(", ");
  return text === "" || /^(?:mailto|invalid):/i.test(text) ? null : text;
}

function readPosition(component: ICAL.Component, accuracy: string | null): EventPosition | null {
  const values = (component.getFirstProperty("geo")?.toJSON() as unknown[] | undefined)?.[3];
  if (!Array.isArray(values) || values.length !== 2) return null;
  const [latitude, longitude] = values.map(Number) as [number, number];
  // Programs write 0;0 when they know no position.
  if (latitude === 0 && longitude === 0) return null;
  if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) return null;
  return { latitude, longitude, accuracy: accuracy?.toUpperCase() ?? null };
}
