import type { EventPosition } from "../events/further-fields.ts";
import type { SourceEvent } from "../events/source-event.ts";

/** What feeds say about a place that they name by a UID. */
export interface FeedPlaceData {
  uid: string;
  name: string | null;
  shortName: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  /** See `EventPosition`. */
  accuracy: string | null;
}

/** What feeds say about an organiser or co-organiser with a UID. Not for publication. */
export interface FeedOrganizerData {
  uid: string;
  name: string | null;
  shortName: string | null;
  email: string | null;
  phone: string | null;
  /** As delivered. */
  url: string | null;
  /** `X-ORGANIZER-ADDRESS`, which only few feeds have. */
  address: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface FeedRecords {
  places: FeedPlaceData[];
  organizers: FeedOrganizerData[];
}

interface Delivered {
  /** `slug` of its source. */
  source: string;
  event: SourceEvent;
}

/** They are database keys, whose size is limited. */
const MAX_UID_LENGTH = 500;

/**
 * The places and organisers that the events name by a UID, one entry for each UID whatever the
 * source. Each value comes from the first event that has it: sources with a higher priority first,
 * then later events. The order of `events` makes no difference.
 */
export function collectFeedRecords(
  events: readonly Delivered[],
  priorities: ReadonlyMap<string, number>,
): FeedRecords {
  const places = new Map<string, FeedPlaceData>();
  const organizers = new Map<string, FeedOrganizerData>();
  const withUid = events.filter(
    ({ event }) =>
      event.locationDetails.uid !== null ||
      event.organizerDetails.uid !== null ||
      event.coOrganizers.some(({ uid }) => uid !== null),
  );
  const priorityOf = ({ source }: Delivered) => priorities.get(source) ?? 0;
  const sorted = withUid
    .map((each) => ({ ...each, start: startOf(each.event), key: keyOf(each) }))
    .toSorted(
      (a, b) => priorityOf(b) - priorityOf(a) || compare(b.start, a.start) || compare(a.key, b.key),
    );

  for (const { event } of sorted) {
    const { organizer, organizerDetails, coOrganizers, locationDetails, position, properties } =
      event;
    const isOfOrganizer = position?.accuracy === "ORGANIZER";
    add(places, locationDetails.uid, {
      name: event.location,
      shortName: locationDetails.shortName,
      address: locationDetails.address,
      ...coordinates(isOfOrganizer ? null : position),
      accuracy: isOfOrganizer ? null : (position?.accuracy ?? null),
    });
    const address = organizer?.address?.replace(/^mailto:/i, "") ?? null;
    add(organizers, organizerDetails.uid, {
      name: organizer?.name ?? null,
      shortName: organizerDetails.shortName,
      email: organizerDetails.email ?? (address?.includes("@") ? address : null),
      phone: organizerDetails.phone,
      url: organizerDetails.url,
      address: properties["X-ORGANIZER-ADDRESS"]?.join("\n") ?? null,
      ...coordinates(isOfOrganizer ? position : null),
    });
    for (const { uid, ...details } of coOrganizers) {
      add(organizers, uid, { ...details, address: null, ...coordinates(null) });
    }
  }
  return { places: inOrder(places), organizers: inOrder(organizers) };
}

const coordinates = (position: EventPosition | null) => ({
  latitude: position?.latitude ?? null,
  longitude: position?.longitude ?? null,
});

/** Fills in what is not known yet. Coordinates and their accuracy belong together. */
function add<T extends FeedPlaceData | FeedOrganizerData>(
  records: Map<string, T>,
  uid: string | null,
  values: Omit<T, "uid">,
): void {
  if (uid === null || uid.length > MAX_UID_LENGTH) return;
  const known = records.get(uid);
  if (!known) {
    records.set(uid, { uid, ...values } as T);
    return;
  }
  const hasPosition = known.latitude !== null;
  for (const [field, value] of Object.entries(values)) {
    const isPosition = field === "latitude" || field === "longitude" || field === "accuracy";
    if (known[field as keyof T] === null && !(isPosition && hasPosition)) {
      known[field as keyof T] = value as T[keyof T];
    }
  }
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const startOf = ({ time }: SourceEvent) => (time.allDay ? time.startsOn : time.startsAt);
const keyOf = ({ source, event }: Delivered) =>
  JSON.stringify([source, event.uid, event.recurrenceId]);
const inOrder = <T extends { uid: string }>(records: ReadonlyMap<string, T>) =>
  [...records.values()].toSorted((a, b) => compare(a.uid, b.uid));
