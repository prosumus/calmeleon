import type { EventContent, EventTime } from "@calmeleon/core";
import type { PublishedEventInput } from "@calmeleon/db";

/** The columns of a published event that follow from its source events. */
export type DerivedColumns = Omit<
  PublishedEventInput,
  "id" | "originId" | "seriesId" | "recurrenceId" | "withdrawnAt"
>;

/** @param unitIds ID of each unit, by its path */
export function toColumns(
  { time, unit, title, recurrence, ...content }: EventContent,
  unitIds: ReadonlyMap<string, string>,
): DerivedColumns {
  return {
    ...content,
    title: title ?? "",
    ...toTimes(time, content.timeZone),
    // An interface is not assignable to a JSON type, although this one holds only JSON.
    recurrence: recurrence as unknown as DerivedColumns["recurrence"],
    unitId: unit === null ? null : (unitIds.get(unit) ?? null),
  };
}

function toTimes(time: EventTime, timeZone: string) {
  if (!time.allDay) {
    return {
      allDay: false,
      startsAt: new Date(time.startsAt),
      endsAt: new Date(time.endsAt),
      startsOn: null,
      endsOn: null,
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
  };
}
