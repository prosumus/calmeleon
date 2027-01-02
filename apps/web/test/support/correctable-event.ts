import { NO_FURTHER_FIELDS, type SourceEvent } from "@calmeleon/core";
import type { Database } from "@calmeleon/db";
import { publishEvents } from "@calmeleon/pipeline";

/** Publishes one event that no other test uses, from a source whose events may be published. */
export async function addCorrectableEvent(database: Database, unitId: string): Promise<void> {
  const source = await database.sources.create({
    slug: "correctable",
    name: "Kalender des Chors",
    url: "https://example.org/feed.ics",
    ownerUnitId: unitId,
    defaultUnitId: unitId,
    publishPermission: "Mail vom 1. Januar",
    enabled: false,
  });
  const event: SourceEvent = {
    uid: "correctable",
    recurrenceId: null,
    title: "Chorabend",
    description: null,
    location: "Aula",
    organizer: null,
    contact: null,
    categories: [],
    url: null,
    status: "confirmed",
    visibility: "public",
    time: {
      allDay: false,
      startsAt: "2027-09-10T17:00:00Z",
      endsAt: "2027-09-10T19:00:00Z",
      timeZone: "Europe/Berlin",
    },
    recurrence: null,
    ...NO_FURTHER_FIELDS,
    raw: "",
  };
  await database.sourceEvents.upsert({ sourceId: source.id, event, contentHash: "1" });
  await publishEvents(database, new Date("2027-02-01T12:00:00Z"));
}
