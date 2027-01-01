import type { SourceEvent } from "../events/source-event.ts";

/** Fields that conditions can look at. */
export const conditionFields = [
  "title",
  "description",
  "location",
  "organizer",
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

const present = (...values: (string | null)[]) => values.filter((value) => value !== null);

/** The address as people write it, without `mailto:`. */
const plainAddress = (address: string | null) => address?.replace(/^mailto:/i, "") ?? null;

/** All values of a field. A condition on the field applies if it applies to one of them. */
export function fieldValues({ event, source }: RuleInput, field: ConditionField): string[] {
  switch (field) {
    case "source":
      return [source];
    case "categories":
      return event.categories;
    case "organizer":
      return present(event.organizer?.name ?? null, plainAddress(event.organizer?.address ?? null));
    default:
      return present(event[field]);
  }
}

/** The fields under the names that expressions use, with empty values for missing ones. */
export function expressionVariables({ event, source }: RuleInput) {
  return {
    title: event.title ?? "",
    description: event.description ?? "",
    location: event.location ?? "",
    organizer: event.organizer?.name ?? "",
    organizerAddress: plainAddress(event.organizer?.address ?? null) ?? "",
    contact: event.contact ?? "",
    categories: event.categories,
    url: event.url ?? "",
    source,
  };
}
export type ExpressionVariables = ReturnType<typeof expressionVariables>;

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
