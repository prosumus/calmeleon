/** What the model gets to read of an event. */
export interface DescribedEvent {
  title: string | null;
  location: string | null;
  description: string | null;
}

/** Descriptions often go on with directions, prices and terms, which say little about the event. */
const MAX_DESCRIPTION = 300;
const MAX_TEXT = 200;

// Addresses on the web, e-mail addresses, and numbers with at least 7 digits that start with 0 or +.
const CONTACTS = [
  /\b(?:https?:\/\/|webcal:\/\/|www\.)\S+/giu,
  /(?:mailto:)?[^\s<>()[\],;:"]+@[^\s<>()[\],;:"]+/giu,
  /(?<![\p{L}\p{N}])(?:\+|\(?0)(?:[\s()/.-]{0,3}\d){6,}/gu,
];

/**
 * The text that stands for an event, without contact details. `null` if it has no title, because
 * the rest alone does not tell what it is.
 */
export function eventText({ title, location, description }: DescribedEvent): string | null {
  const [name, place, details] = [
    clean(title, MAX_TEXT),
    clean(location, MAX_TEXT),
    clean(description, MAX_DESCRIPTION),
  ];
  if (!name) return null;
  return [name, place, details].filter(Boolean).join(". ");
}

function clean(text: string | null, maxLength: number): string {
  // Cut before the search, so that a huge text costs nothing. A cut contact goes with the rest.
  let result = (text ?? "").slice(0, 4 * maxLength).replace(/<[^<>]*>/gu, " ");
  for (const pattern of CONTACTS) result = result.replace(pattern, " ");
  return result.replace(/\s+/gu, " ").trim().slice(0, maxLength).trim();
}
