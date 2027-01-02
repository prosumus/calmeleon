import type {
  CorrectableValues,
  CorrectedValues,
  EventContent,
  Position,
  Recurrence,
  UncorrectedEvent,
  ZonedEventTime,
} from "@calmeleon/core";
import { toTime, type PublishedEvent, type PublishedEventInput } from "@calmeleon/db";

/** The columns of a published event that follow from its source events and its corrections. */
export type DerivedColumns = Omit<
  PublishedEventInput,
  "id" | "originId" | "seriesId" | "recurrenceId" | "withdrawnAt"
>;

/** @param unitIds ID of each unit, by its path */
export function toUncorrected(
  { time, timeZone, unit, recurrence, position, ...content }: EventContent,
  unitIds: ReadonlyMap<string, string>,
): UncorrectedEvent & { position: Position | null } {
  return {
    values: {
      title: content.title,
      description: content.description,
      location: content.location,
      url: content.url,
      organizerName: content.organizerName,
      categories: content.categories,
      time: { ...time, timeZone },
      status: content.status,
      visibility: content.visibility,
      placeId: content.placeId,
      unitId: unit === null ? null : (unitIds.get(unit) ?? null),
    },
    recurrence,
    position,
  };
}

export function toColumns(
  { values: { time, title, ...values }, sourceValues }: CorrectedValues,
  { recurrence, position }: { recurrence: Recurrence | null; position: Position | null },
): DerivedColumns {
  // Coordinates from a source are not where an editor moved the event.
  const isMoved = sourceValues && ("location" in sourceValues || "placeId" in sourceValues);
  return {
    ...values,
    title: title ?? "",
    ...toTimes(time),
    latitude: isMoved ? null : (position?.latitude ?? null),
    longitude: isMoved ? null : (position?.longitude ?? null),
    // Interfaces are not assignable to a JSON type, although these hold only JSON.
    recurrence: recurrence as unknown as DerivedColumns["recurrence"],
    sourceValues: sourceValues as unknown as DerivedColumns["sourceValues"],
  };
}

/** The opposite of `toColumns`: what is published in the fields that editors can correct. */
export function toValues(event: PublishedEvent): CorrectableValues {
  return {
    title: event.title || null,
    description: event.description,
    location: event.location,
    url: event.url,
    organizerName: event.organizerName,
    categories: [...event.categories],
    time: { ...toTime(event), timeZone: event.timeZone },
    status: event.status,
    visibility: event.visibility,
    unitId: event.unitId,
    placeId: event.placeId,
  };
}

function toTimes(time: ZonedEventTime) {
  const { timeZone } = time;
  if (!time.allDay) {
    return {
      allDay: false,
      startsAt: new Date(time.startsAt),
      endsAt: new Date(time.endsAt),
      startsOn: null,
      endsOn: null,
      timeZone,
    };
  }
  const midnight = (day: string) =>
    new Date(Temporal.PlainDate.from(day).toZonedDateTime(timeZone).epochMilliseconds);
  return {
    allDay: true,
    startsAt: midnight(time.startsOn),
    endsAt: midnight(time.endsOn),
    startsOn: time.startsOn,
    endsOn: time.endsOn,
    timeZone,
  };
}
