import { NO_FURTHER_FIELDS, type SourceEvent } from "@calmeleon/core";
import type { Database, SourceInput } from "@calmeleon/db";

/** Adds a source whose events may be published, unless `input` says otherwise. */
export async function addSource(
  database: Database,
  slug: string,
  input: Partial<SourceInput> & { ownerUnitId: string | null },
): Promise<string> {
  const { id } = await database.sources.create({
    slug,
    name: slug,
    url: "https://example.org/secret-token.ics",
    publishPermission: "Mail of 1 January",
    defaultUnitId: input.ownerUnitId,
    ...input,
  });
  return id;
}

/** Stores an event as if its source had delivered it. `publishEvents` then publishes it. */
export async function addEvent(
  database: Database,
  sourceId: string,
  event: Partial<SourceEvent> & Pick<SourceEvent, "uid">,
): Promise<void> {
  await database.sourceEvents.upsert({
    sourceId,
    contentHash: "1",
    event: {
      recurrenceId: null,
      title: null,
      description: null,
      location: null,
      organizer: null,
      contact: null,
      categories: [],
      url: null,
      status: "confirmed",
      visibility: "public",
      time: { allDay: true, startsOn: "2027-03-10", endsOn: "2027-03-11" },
      recurrence: null,
      ...NO_FURTHER_FIELDS,
      raw: "BEGIN:VEVENT\r\nEND:VEVENT",
      ...event,
    },
  });
}

/** From 18:00 to 20:00 UTC on this day. */
export const evening = (day: string): SourceEvent["time"] => ({
  allDay: false,
  startsAt: `${day}T18:00:00Z`,
  endsAt: `${day}T20:00:00Z`,
  timeZone: "Europe/Berlin",
});
