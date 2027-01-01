import { DEFAULT_TIME_ZONE, NO_ADDRESS, type PlaceKind, type SourceEvent } from "@calmeleon/core";
import type { Database, PlaceInput as NewPlace } from "@calmeleon/db";
import { publishEvents } from "@calmeleon/pipeline";

import { addEvent, addSource } from "./stored-events.ts";

/** The day so many days from today, where the website is. */
export const dayFromNow = (days: number): string =>
  Temporal.Now.plainDateISO(DEFAULT_TIME_ZONE).add({ days }).toString();

function at(days: number, start: string, end: string): SourceEvent["time"] {
  const instant = (time: string) =>
    Temporal.PlainDateTime.from(`${dayFromNow(days)}T${time}`)
      .toZonedDateTime(DEFAULT_TIME_ZONE)
      .toInstant()
      .toString();
  return {
    allDay: false,
    startsAt: instant(start),
    endsAt: instant(end),
    timeZone: DEFAULT_TIME_ZONE,
  };
}

const placesOfReading: [PlaceKind, string, string | null][] = [
  ["country", "Musterland", null],
  ["city", "Musterstadt", null],
  ["building", "Rathaus", "Marktplatz 1"],
  ["room", "Ratssaal", null],
];

/**
 * Publishes events around today: a reading in a room of the town hall and an exhibition that is open already by the city, a
 * weekly choir and a cancelled run by the school. Also publishes the calendar "Chor".
 */
export async function addPublicEvents(
  database: Database,
  units: { city: string; school: string },
): Promise<void> {
  const city = await addSource(database, "public-city", {
    name: "Kalender des Rathauses",
    ownerUnitId: units.city,
  });
  const school = await addSource(database, "public-school", {
    name: "Kalender der Chöre",
    ownerUnitId: units.school,
  });
  let parentId: string | null = null;
  for (const [kind, name, address] of placesOfReading) {
    const place: NewPlace = { ...NO_ADDRESS, aliases: [], kind, name, address, parentId };
    parentId = (await database.places.create(place)).id;
  }
  await addEvent(database, city, {
    uid: "reading",
    title: "Lesung im Ratssaal",
    description:
      "Eintritt frei.\n<b>Karten</b>: https://example.org/karten oder javascript:alert(1)",
    location: "Ratssaal, Rathaus",
    categories: ["Lesung"],
    url: "https://example.org/lesung",
    time: at(3, "19:00", "21:00"),
  });
  await addEvent(database, city, {
    uid: "exhibition",
    title: "Ausstellung der Fotogruppe",
    time: { allDay: true, startsOn: dayFromNow(-3), endsOn: dayFromNow(11) },
  });
  await addEvent(database, city, { uid: "private", title: "Geheimes", visibility: "private" });
  await addEvent(database, school, {
    uid: "choir",
    title: "Offenes Singen",
    categories: ["Chor"],
    time: at(1, "18:00", "19:30"),
    recurrence: { rules: ["FREQ=WEEKLY;COUNT=5"], additional: [], excluded: [] },
  });
  await addEvent(database, school, {
    uid: "run",
    title: "Lauf der Musikschule",
    status: "cancelled",
    time: at(5, "10:00", "12:00"),
  });
  await publishEvents(database, new Date());
  await database.publishedCalendars.create({
    slug: "chor",
    name: "Chor",
    ownerUnitId: units.school,
    filter: { category: ["Chor"] },
  });
}
