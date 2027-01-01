import type { Database } from "@calmeleon/db";
import { openDatabase } from "@calmeleon/db";
import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";
import { publishEvents } from "@calmeleon/pipeline";
import { afterAll, beforeAll, expect, test } from "vitest";

import { loadCalendar } from "../../src/calendar/load-calendar.ts";
import { addPublicEvents, dayFromNow } from "../support/public-events.ts";
import { addEvent, addSource, evening } from "../support/stored-events.ts";
import { freePort, startWebServer, type WebServer } from "../support/web-server.ts";

// Pages of the built website with events in the database, without the login.
let databaseServer: TestDatabase;
let database: Database;
let server: WebServer;

async function read(path: string, status = 200): Promise<string> {
  const response = await fetch(new URL(path, server.url));
  expect(response.status, path).toBe(status);
  // Scripts repeat the texts for the browser; only what is shown counts.
  return (await response.text()).replaceAll(/<script.*?<\/script>/gs, "");
}
const eventLink = (html: string, title: string): string => {
  const links = [...html.matchAll(/<a[^>]* href="(\/events\/[^"]+)"[^>]*>(.*?)<\/a>/gs)];
  const link = links.find(([, , content]) => content!.includes(title));
  return link![1]!.replaceAll("&amp;", "&");
};

beforeAll(async () => {
  databaseServer = await startTestDatabase();
  database = openDatabase({ url: databaseServer.url });
  const { orgUnits, ruleSets } = database;
  const city = await orgUnits.create({
    slug: "stadt",
    name: "Stadt",
    parentId: null,
    address: "Marktplatz 1",
    latitude: 50.1,
    longitude: 8.5,
  });
  const school = await orgUnits.create({
    slug: "musikschule",
    name: "Musikschule",
    parentId: city.id,
  });
  const { id } = await ruleSets.createDraft({
    version: 1,
    duplicates: [{ name: "Gleicher Titel", require: { title: "equal" }, verdict: "merge" }],
  });
  await ruleSets.activate(id, new Date());
  const paper = await addSource(database, "paper", {
    name: "Kalender der Zeitung",
    ownerUnitId: city.id,
  });
  await addEvent(database, paper, {
    uid: "exhibition",
    title: "Ausstellung der Fotogruppe",
    time: { allDay: true, startsOn: dayFromNow(-3), endsOn: dayFromNow(11) },
  });
  await addPublicEvents(database, { city: city.id, school: school.id });
  server = await startWebServer(await freePort(), {
    DATABASE_URL: databaseServer.url,
    APP_URL: "",
    AUTH_SECRET: "",
    SETUP_CODE: "",
  });
});
afterAll(async () => {
  await server?.stop();
  await database?.close();
  await databaseServer?.stop();
});

test("the list has all public dates from today on", async () => {
  const html = await read("/");

  expect(html).toContain("8 Termine auf dieser Seite");
  expect(html.match(/Offenes Singen/g)).toHaveLength(5);
  expect(html.match(/Ausstellung der Fotogruppe/g)).toHaveLength(1);
  expect(html).toContain("Abgesagt");
  expect(html).not.toContain("Geheimes");
});

test("the filter of the address applies, also to the units below", async () => {
  expect(await read("/?unit=stadt")).toContain("8 Termine");
  const school = await read("/?unit=stadt/musikschule&-category=chor&utm_source=mail");
  expect(school).toContain("1 Termin auf");
  expect(school).toContain("Ausgeschlossen: chor");
  expect(await read("/?q=nichts")).toContain("Zu diesem Filter stehen keine Veranstaltungen an.");
  const places = await database.places.list();
  const town = places.find(({ name }) => name === "Musterstadt")!;
  const reading = await read(`/?place=${town.id}`);
  expect(reading).toContain("1 Termin auf");
  expect(reading).toContain("Ratssaal, Rathaus, Musterstadt");
  expect(await read(`/?-place=${town.id}`)).toContain("7 Termine");
  expect(await read("/?place=nirgendwo")).toContain("Dieser Filter ist nicht gültig.");
  expect(await read("/?unit=nirgendwo")).toContain("Dieser Filter ist nicht gültig.");
  expect(await read("/?cursor=x")).toContain("Dieser Filter ist nicht gültig.");
});

test("the page of an event names all sources, and its text cannot do harm", async () => {
  const list = await read("/");
  const exhibition = await read(eventLink(list, "Ausstellung der Fotogruppe"));
  expect(exhibition).toContain("Quellen");
  expect(exhibition).toContain("Kalender der Zeitung, Kalender des Rathauses");

  const reading = await read(eventLink(list, "Lesung im Ratssaal"));
  expect(reading).toContain("<title>Lesung im Ratssaal");
  expect(reading).toContain("Ratssaal, Rathaus, Marktplatz 1, Musterstadt");
  expect(reading).toContain('href="https://www.google.com/maps/search/?api=1');
  expect(reading).toContain("19:00 bis 21:00 Uhr");
  expect(reading).toContain('href="https://example.org/karten"');
  expect(reading).toContain("&lt;b&gt;Karten&lt;/b&gt;");
  expect(reading).not.toContain('href="javascript:');
});

test("the page of a series shows the chosen date and the others", async () => {
  const list = await read("/?category=Chor");
  const html = await read(eventLink(list, "Offenes Singen"));
  expect(html).toContain("Weitere Termine");
  expect(html.match(/18:00 bis 19:30 Uhr/g)).toHaveLength(5);
});

test.each(["/events/1", "/events/00000000-0000-4000-8000-000000000000"])(
  "%s is not found",
  async (path) => {
    expect(await read(path, 404)).toContain("nicht gefunden");
  },
);

test("the map shows each event once, at the nearest organisation with coordinates", async () => {
  const all = await read("/?view=map");
  expect(all).toContain("4 Veranstaltungen auf der Karte");
  expect(all).toContain("Marktplatz 1");
  expect(all.match(/Offenes Singen/g)).toHaveLength(1);
  expect(all).toContain("und 4 weitere Termine");
  expect(all).not.toContain("Nicht auf der Karte");
  expect(all).not.toContain("Geheimes");

  expect(await read("/?view=map&q=Ratssaal")).toContain("1 Veranstaltung auf der Karte");
  expect(await read("/?view=map&q=nichts")).toContain("Zu diesem Filter stehen keine");
});

test("the map shows an event in a room where its building is", async () => {
  const building = (await database.places.list()).find(({ name }) => name === "Rathaus")!;
  await database.places.update(building.id, { latitude: 50.2, longitude: 8.6 });

  const { content } = await loadCalendar(database, { view: "map", q: "Ratssaal" }, new Date());
  expect(content).toMatchObject({
    locations: [{ kind: "place", name: "Ratssaal, Rathaus, Musterstadt", latitude: 50.2 }],
    missing: [],
  });
  expect(await read("/?view=map&q=Ratssaal")).not.toContain("Der Veranstaltungsort kann");
});

test("the map counts events without coordinates", async () => {
  const unit = await database.orgUnits.create({ slug: "verein", name: "Verein", parentId: null });
  const source = await addSource(database, "club", { ownerUnitId: unit.id });
  await addEvent(database, source, {
    uid: "trip",
    title: "Ausflug",
    time: { allDay: true, startsOn: dayFromNow(2), endsOn: dayFromNow(3) },
  });
  await publishEvents(database, new Date());

  const html = await read("/?view=map&unit=verein");
  expect(html).toContain("Nicht auf der Karte (1)");
  expect(html).toContain("Ausflug");
  expect(html).not.toContain("OpenFreeMap");
});

test("the month has whole weeks, and the list has pages", async () => {
  const now = new Date("2029-02-10T12:00:00Z");
  const unit = await database.orgUnits.create({ slug: "later", name: "Later", parentId: null });
  const source = await addSource(database, "later", { ownerUnitId: unit.id });
  // March 2029 begins on a Thursday: the view shows 26 February to 8 April.
  const days = ["2029-02-25", "2029-02-26", "2029-03-31", "2029-04-08", "2029-04-09"];
  for (const day of days) {
    await addEvent(database, source, { uid: day, title: day, time: evening(day) });
  }
  await addEvent(database, source, {
    uid: "daily",
    title: "Daily",
    categories: ["Daily"],
    time: evening("2029-02-10"),
    recurrence: { rules: ["FREQ=DAILY;COUNT=60"], additional: [], excluded: [] },
  });
  await publishEvents(database, now);

  const month = await loadCalendar(
    database,
    { view: "month", month: "2029-03", "-category": "Daily" },
    now,
  );
  expect(month.content).toMatchObject({ previous: "2029-02", next: "2029-04", isComplete: true });
  expect("items" in month.content && month.content.items.map(({ event }) => event.title)).toEqual(
    days.slice(1, 4),
  );

  const first = (await loadCalendar(database, { category: "Daily" }, now)).content;
  if (first.view !== "list") throw new Error("not a list");
  expect(first.items).toHaveLength(50);
  const second = (
    await loadCalendar(database, { category: "Daily", cursor: first.nextCursor! }, now)
  ).content;
  expect(second).toMatchObject({ view: "list", nextCursor: null });
  expect("items" in second && second.items).toHaveLength(10);
});
