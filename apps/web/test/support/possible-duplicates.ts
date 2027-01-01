import type { SourceEvent } from "@calmeleon/core";
import type { Database } from "@calmeleon/db";
import { publishEvents } from "@calmeleon/pipeline";

const now = new Date("2027-02-01T12:00:00Z");

/**
 * Stores two sources, one for the city and one for the school, that both have a concert under
 * similar names and a course on two levels. Both pairs wait for a decision.
 */
export async function addPossibleDuplicates(
  database: Database,
  units: { city: string; school: string },
): Promise<void> {
  const { id } = await database.ruleSets.createDraft({
    version: 1,
    duplicates: [
      { name: "Ähnliche Titel", require: { title: { similarity: 0.7 } }, verdict: "review" },
    ],
  });
  await database.ruleSets.activate(id, now);

  const titles = {
    city: ["Sommerkonzert im Park", "Klavierkurs A1"],
    school: ["Sommerkonzert der Musikschule im Park", "Klavierkurs B1"],
  };
  for (const unit of ["city", "school"] as const) {
    const source = await database.sources.create({
      slug: `duplicates-${unit}`,
      name: unit === "city" ? "Stadtkalender" : "Kalender der Musikschule",
      url: "https://example.org/feed.ics",
      ownerUnitId: units[unit],
      defaultUnitId: units[unit],
    });
    for (const [index, title] of titles[unit].entries()) {
      const event: SourceEvent = {
        uid: `${unit}-${index}`,
        recurrenceId: null,
        title,
        description: null,
        location: "Stadtpark",
        organizer: null,
        contact: null,
        categories: [],
        url: null,
        status: "confirmed",
        visibility: "public",
        time: { allDay: true, startsOn: `2027-06-0${index + 1}`, endsOn: `2027-06-0${index + 2}` },
        recurrence: null,
        raw: "",
      };
      await database.sourceEvents.upsert({ sourceId: source.id, event, contentHash: "1" });
    }
  }
  await publishEvents(database, now);
}
