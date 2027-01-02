import { PROPERTY_NAME, UNAVAILABLE_PROPERTIES } from "../events/further-fields.ts";
import type { SourceEvent } from "../events/source-event.ts";

/** Fields that conditions can look at. */
export const conditionFields = [
  "title",
  "description",
  "location",
  "organizer",
  "organizerShort",
  "organizerUid",
  "organizerEmail",
  "organizerPhone",
  "organizerUrl",
  "coOrganizer",
  "coOrganizerShort",
  "coOrganizerUid",
  "coOrganizerEmail",
  "coOrganizerPhone",
  "coOrganizerUrl",
  "locationShort",
  "locationUid",
  "locationAddress",
  "geo",
  "geoAccuracy",
  "contact",
  "categories",
  "url",
  "source",
] as const;
export type ConditionField = (typeof conditionFields)[number];

/** Fields that `transform` rules can change. */
export const transformFields = [
  "title",
  "description",
  "location",
  "organizer",
  "contact",
  "categories",
  "url",
] as const;
export type TransformField = (typeof transformFields)[number];

/** An event together with the `slug` of its source. */
export interface RuleInput {
  event: SourceEvent;
  source: string;
}

/** ICS properties that are fields, and how conditions and expressions call them. */
const fieldOfProperty: Readonly<Record<string, ConditionField>> = {
  SUMMARY: "title",
  DESCRIPTION: "description",
  LOCATION: "location",
  ORGANIZER: "organizer",
  CONTACT: "contact",
  CATEGORIES: "categories",
  URL: "url",
  "X-ORGANIZER-SHORT": "organizerShort",
  "X-ORGANIZER-UID": "organizerUid",
  "X-ORGANIZER-EMAIL": "organizerEmail",
  "X-ORGANIZER-PHONE": "organizerPhone",
  "X-ORGANIZER-URL": "organizerUrl",
  "X-CO-ORGANIZER": "coOrganizer",
  "X-CO-ORGANIZER-SHORT": "coOrganizerShort",
  "X-CO-ORGANIZER-UID": "coOrganizerUid",
  "X-CO-ORGANIZER-EMAIL": "coOrganizerEmail",
  "X-CO-ORGANIZER-PHONE": "coOrganizerPhone",
  "X-CO-ORGANIZER-URL": "coOrganizerUrl",
  "X-LOCATION-SHORT": "locationShort",
  "X-LOCATION-UID": "locationUid",
  "X-LOCATION-ADDRESS": "locationAddress",
  GEO: "geo",
  "X-GEO-ACCURACY": "geoAccuracy",
};

/** Whether rules can ask for an ICS property with this name. */
export const isPropertyName = (name: string): boolean =>
  PROPERTY_NAME.test(name) && !UNAVAILABLE_PROPERTIES.has(name.toUpperCase());

const present = (...values: (string | null)[]) => values.filter((value) => value !== null);

/** The address as people write it, without `mailto:`. */
const plainAddress = (address: string | null) => address?.replace(/^mailto:/i, "") ?? null;

/** All values of any ICS property. The name can be in any case. */
export function propertyValues(input: RuleInput, name: string): string[] {
  const key = name.toUpperCase();
  const field = Object.hasOwn(fieldOfProperty, key) ? fieldOfProperty[key] : undefined;
  if (field) return fieldValues(input, field);
  const { properties } = input.event;
  return Object.hasOwn(properties, key) ? properties[key]! : [];
}

/** All values of a field. A condition on the field applies if it applies to one of them. */
export function fieldValues({ event, source }: RuleInput, field: ConditionField): string[] {
  switch (field) {
    case "source":
      return [source];
    case "categories":
      return event.categories;
    case "organizer":
      return present(event.organizer?.name ?? null, plainAddress(event.organizer?.address ?? null));
    case "organizerShort":
      return present(event.organizerDetails.shortName);
    case "organizerUid":
      return present(event.organizerDetails.uid);
    case "organizerEmail":
      return present(event.organizerDetails.email);
    case "organizerPhone":
      return present(event.organizerDetails.phone);
    case "organizerUrl":
      return present(event.organizerDetails.url);
    case "coOrganizer":
      return present(...event.coOrganizers.map(({ name }) => name));
    case "coOrganizerShort":
      return present(...event.coOrganizers.map(({ shortName }) => shortName));
    case "coOrganizerUid":
      return present(...event.coOrganizers.map(({ uid }) => uid));
    case "coOrganizerEmail":
      return present(...event.coOrganizers.map(({ email }) => email));
    case "coOrganizerPhone":
      return present(...event.coOrganizers.map(({ phone }) => phone));
    case "coOrganizerUrl":
      return present(...event.coOrganizers.map(({ url }) => url));
    case "locationShort":
      return present(event.locationDetails.shortName);
    case "locationUid":
      return present(event.locationDetails.uid);
    case "locationAddress":
      return present(event.locationDetails.address);
    case "geo":
      return event.position ? [`${event.position.latitude};${event.position.longitude}`] : [];
    case "geoAccuracy":
      return present(event.position?.accuracy ?? null);
    default:
      return present(event[field]);
  }
}

/** Fields that are lists in expressions. */
export const listFields = [
  "categories",
  "coOrganizer",
  "coOrganizerShort",
  "coOrganizerUid",
  "coOrganizerEmail",
  "coOrganizerPhone",
  "coOrganizerUrl",
] as const satisfies readonly ConditionField[];
type ListField = (typeof listFields)[number];
type TextField = Exclude<ConditionField, ListField> | "organizerAddress";

/** Fields that are texts in expressions. */
export const textFields = [
  ...conditionFields.filter((field) => !(listFields as readonly string[]).includes(field)),
  "organizerAddress",
] as readonly TextField[];

export interface ExpressionVariables {
  texts: Record<TextField, string>;
  lists: Record<ListField, string[]>;
  /** The first value of any ICS property, or an empty text. */
  property: (name: string) => string;
}

/** The fields under the names that expressions use, with empty values for missing ones. */
export function expressionVariables(input: RuleInput): ExpressionVariables {
  const { organizer } = input.event;
  const text = (field: TextField) => {
    // For conditions, the organiser has two values.
    if (field === "organizer") return organizer?.name ?? "";
    if (field === "organizerAddress") return plainAddress(organizer?.address ?? null) ?? "";
    return fieldValues(input, field)[0] ?? "";
  };
  const all = <K extends string, V>(fields: readonly K[], value: (field: K) => V) =>
    Object.fromEntries(fields.map((field) => [field, value(field)])) as Record<K, V>;
  return {
    texts: all(textFields, text),
    lists: all(listFields, (field) => fieldValues(input, field)),
    property: (name) => propertyValues(input, name)[0] ?? "",
  };
}

/**
 * Returns the event with `change` applied to every value of the field; the given event stays as
 * it is. As in every source event, texts are trimmed and empty ones count as missing.
 */
export function changeField(
  event: SourceEvent,
  field: TransformField,
  change: (text: string) => string,
): SourceEvent {
  const changed = (text: string | null) => (text === null ? null : change(text).trim() || null);
  switch (field) {
    case "categories":
      return { ...event, categories: [...new Set(present(...event.categories.map(changed)))] };
    case "organizer": {
      if (!event.organizer) return event;
      const organizer = { ...event.organizer, name: changed(event.organizer.name) };
      return { ...event, organizer: organizer.name || organizer.address ? organizer : null };
    }
    default:
      return { ...event, [field]: changed(event[field]) };
  }
}
