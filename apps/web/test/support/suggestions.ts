import { NO_FURTHER_FIELDS, type SourceEvent } from "@calmeleon/core";
import type { Database } from "@calmeleon/db";
import { publishEvents } from "@calmeleon/pipeline";

/** Lets suggestions of both kinds appear, as if they had been right often enough. */
export async function showSuggestions({ suggestionSettings }: Database): Promise<void> {
  for (const kind of ["unit", "category"] as const) {
    await suggestionSettings.setLimits(kind, {
      isEnabled: true,
      requiredDecisions: 200,
      requiredPrecision: 0.9,
    });
    await suggestionSettings.setQuality(kind, { checked: 250, right: 240 }, new Date(0));
  }
}

/**
 * Publishes an event without a unit and a similar one of the unit, and suggests the unit and two
 * categories for the first. Visitors see neither, because their source may not be published.
 */
export async function addSuggestions(database: Database, unitId: string) {
  const source = async (slug: string, defaultUnitId: string | null) =>
    (
      await database.sources.create({
        slug,
        name: slug,
        url: "https://example.org/feed.ics",
        ownerUnitId: unitId,
        defaultUnitId,
        enabled: false,
      })
    ).id;
  const deliver = async (sourceId: string, title: string) => {
    const event: SourceEvent = {
      uid: title,
      recurrenceId: null,
      title,
      description: null,
      location: "Probenraum",
      organizer: null,
      contact: null,
      categories: [],
      url: null,
      status: "confirmed",
      visibility: "public",
      time: { allDay: true, startsOn: "2027-11-05", endsOn: "2027-11-06" },
      recurrence: null,
      ...NO_FURTHER_FIELDS,
      raw: "",
    };
    return (await database.sourceEvents.upsert({ sourceId, event, contentHash: "1" })).id;
  };
  const stored = [
    await deliver(await source("unassigned", null), "Offene Orchesterprobe"),
    await deliver(await source("assigned", unitId), "Probe des Orchesters"),
  ];
  await publishEvents(database, new Date("2027-02-01T12:00:00Z"));
  const [eventId, similarId] = (await database.sourceEvents.listByIds(stored))
    .toSorted((a, b) => stored.indexOf(a.id) - stored.indexOf(b.id))
    .map((row) => row.eventId!) as [string, string];

  const shared = { eventId, basedOn: [similarId] };
  await database.suggestions.replaceOpen("unit", "model", [
    { ...shared, value: unitId, score: 0.93 },
  ]);
  await database.suggestions.replaceOpen("category", "model", [
    { ...shared, value: "Musik", score: 0.8 },
    { ...shared, value: "Probe", score: 0.6 },
  ]);
  return { eventId, similarId };
}
