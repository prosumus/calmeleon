import { randomUUID } from "node:crypto";

import { type EventFilter, NO_ADDRESS, type Recurrence } from "@calmeleon/core";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  openDatabase,
  ReservedSlugError,
  type Database,
  type PublishedEventInput,
} from "../../src/index.ts";
import { sourceEvent } from "../support/events.ts";
import { startTestDatabase, type TestDatabase } from "../support/test-database.ts";

let server: TestDatabase;
let db: Database;
const units: Record<string, string> = {};
const sources: Record<string, string> = {};

beforeAll(async () => {
  server = await startTestDatabase();
  db = openDatabase({ url: server.url });
  for (const [slug, parent] of [["city"], ["music", "city"], ["choir", "music"], ["sports"]]) {
    const parentId = parent === undefined ? null : units[parent]!;
    units[slug!] = (await db.orgUnits.create({ slug: slug!, name: slug!, parentId })).id;
  }
  for (const slug of ["open", "second", "closed"]) {
    const { id } = await db.sources.create({
      slug,
      name: `Feed ${slug}`,
      url: "https://example.org/secret.ics",
      ownerUnitId: units["city"]!,
      publishPermission: slug === "closed" ? null : "Mail of 1 January",
    });
    sources[slug] = id;
  }
});
afterAll(async () => {
  await db?.close();
  await server?.stop();
});

interface Setup extends Partial<PublishedEventInput> {
  /** Slugs of the sources behind the event. */
  from?: string[];
  /** Starts of its occurrences; by default its own start. */
  dates?: string[];
}

/** Stores a published event of one hour with its source events and occurrences. */
async function publish({ from = ["open"], dates, ...changes }: Setup = {}): Promise<string> {
  const startsAt = changes.startsAt ?? new Date("2027-03-01T18:00:00Z");
  const event: PublishedEventInput = {
    id: randomUUID(),
    title: "Concert",
    description: null,
    location: null,
    url: null,
    organizerName: null,
    categories: [],
    latitude: null,
    longitude: null,
    startsAt,
    endsAt: new Date(startsAt.getTime() + 3_600_000),
    allDay: false,
    startsOn: null,
    endsOn: null,
    timeZone: "Europe/Berlin",
    status: "confirmed",
    visibility: "public",
    recurrence: null,
    recurrenceId: null,
    seriesId: null,
    unitId: null,
    placeId: null,
    withdrawnAt: null,
    sourceValues: null,
    originId: null,
    ...changes,
  };
  await db.events.createAll([event]);
  for (const slug of from) {
    const { id } = await db.sourceEvents.upsert({
      sourceId: sources[slug]!,
      event: sourceEvent({ uid: event.id }),
      contentHash: "1",
    });
    await db.sourceEvents.assign([{ id, eventId: event.id }]);
  }
  const occurrences = (dates ?? [startsAt.toISOString()]).map((date) => ({
    startsAt: date,
    endsAt: new Date(Date.parse(date) + 3_600_000).toISOString(),
    startsOn: null,
    endsOn: null,
  }));
  await db.eventOccurrences.replace(new Map([[event.id, occurrences]]));
  return event.id;
}

/** IDs in the list; checks that the feed would have the same events. */
async function select(...filters: EventFilter[]): Promise<string[]> {
  const { items, next } = await db.publicEvents.listOccurrences({ filters, limit: 1_000 });
  expect(next).toBeNull();
  const ids = [...new Set(items.map(({ event }) => event.id))].sort();
  const series = await db.publicEvents.listSeries(filters);
  const inFeed = series.flatMap(({ event, changes }) => [...(event ? [event] : []), ...changes]);
  expect(inFeed.map(({ id }) => id).sort()).toEqual(ids);
  return ids;
}

describe("a filter", () => {
  // Every test marks its events with a category of its own, because all share the database.
  const created: Record<string, string> = {};
  const all: EventFilter = { category: ["filter-test"] };
  const names = (ids: string[]) =>
    Object.keys(created).filter((name) => ids.includes(created[name]!));

  beforeAll(async () => {
    const categories = ["filter-test"];
    const add = async (name: string, event: Setup) => {
      created[name] = await publish({
        ...event,
        categories: [...categories, ...(event.categories ?? [])],
      });
    };
    await add("city", { unitId: units["city"]!, title: "ÜBUNG im Park", location: "Stadtpark" });
    await add("choir", { unitId: units["choir"]!, categories: ["Jazz"], from: ["open", "second"] });
    await add("sports", {
      unitId: units["sports"]!,
      description: "Übungen für alle",
      location: "Große Halle",
      categories: ["Lauf", "MÜNCHEN"],
    });
    await add("none", { title: "100% _Spaß_", from: ["second"] });
  });

  test.each<[string, EventFilter, string[]]>([
    ["nothing", {}, ["city", "choir", "sports", "none"]],
    ["a unit and everything below it", { unit: ["city"] }, ["city", "choir"]],
    ["several units", { unit: ["music", "sports"] }, ["choir", "sports"]],
    ["all but a unit", { "-unit": ["city"] }, ["sports", "none"]],
    ["a unit without one of its parts", { unit: ["city"], "-unit": ["music"] }, ["city"]],
    ["a category in another case", { category: ["jazz", "münchen"] }, ["choir", "sports"]],
    ["a part of a category", { category: ["Jaz"] }, []],
    ["all but a category", { "-category": ["JAZZ"] }, ["city", "sports", "none"]],
    ["a source", { source: ["second"] }, ["choir", "none"]],
    ["all but a source", { "-source": ["second"] }, ["city", "sports"]],
    ["a part of the place", { location: ["GROSSE", "park"] }, ["city", "sports"]],
    ["a place with umlauts", { location: ["große h"] }, ["sports"]],
    ["all but a place, also without one", { "-location": ["park"] }, ["choir", "sports", "none"]],
    ["a word in title or description", { q: ["übung"] }, ["city", "sports"]],
    ["letters written in two parts", { q: ["u\u0308bung"] }, ["city", "sports"]],
    ["signs with a meaning in SQL", { q: ["0% _"] }, ["none"]],
    ["such a sign as itself", { q: ["%"] }, ["none"]],
    ["all but a word", { "-q": ["übung", "spaß"] }, ["choir"]],
    [
      "several fields",
      { unit: ["city", "sports"], q: ["übung"], "-location": ["halle"] },
      ["city"],
    ],
  ])("selects %s", async (_name, filter, expected) => {
    const withIds = Object.fromEntries(
      Object.entries(filter).map(([key, values]) => [
        key,
        /unit$/.test(key)
          ? values.map((slug) => units[slug]!)
          : /source$/.test(key)
            ? values.map((slug) => sources[slug]!)
            : values,
      ]),
    );
    expect(names(await select(all, withIds))).toEqual(expected);
  });

  test("on a unit that no longer exists selects nothing instead of everything", async () => {
    expect(await select(all, { unit: [randomUUID()] })).toEqual([]);
    expect(await select(all, { "-unit": [randomUUID()] })).toHaveLength(4);
  });

  test("takes its values as text and never as SQL", async () => {
    expect(await select(all, { q: [`'); DROP TABLE "Event"; --`, '"}]'] })).toEqual([]);
  });
});

describe("hidden events", () => {
  const secret = async (event: Setup) => {
    const category = randomUUID();
    const id = await publish({ ...event, categories: [category] });
    expect(await select({ category: [category] })).toEqual([]);
    expect(await db.publicEvents.get(id)).toBeNull();
    expect(await db.publicEvents.listCategories(new Date(0))).not.toContain(category);
  };

  test.each<[string, Setup]>([
    ["private", { visibility: "private" }],
    ["confidential", { visibility: "confidential" }],
    ["withdrawn", { withdrawnAt: new Date() }],
    ["without a source", { from: [] }],
    ["from a source without permission", { from: ["closed"] }],
    ["partly from a source without permission", { from: ["open", "closed"] }],
  ])("%s ones appear nowhere", (_name, event) => secret(event));

  test("include changed occurrences of a series that is hidden itself", async () => {
    const seriesId = await publish({ visibility: "private" });
    await secret({ seriesId, recurrenceId: "2027-03-01T18:00:00Z" });
  });

  test("a changed occurrence that is hidden leaves a gap in its series", async () => {
    const category = randomUUID();
    const recurrence: Recurrence = { rules: ["FREQ=WEEKLY;COUNT=3"], additional: [], excluded: [] };
    const seriesId = await publish({
      categories: [category],
      recurrence: recurrence as unknown as NonNullable<PublishedEventInput["recurrence"]>,
      dates: ["2027-03-01T18:00:00Z"],
    });
    const change = (recurrenceId: string, event: Setup) =>
      publish({ seriesId, recurrenceId, categories: [category], ...event });
    await change("2027-03-08T18:00:00Z", { visibility: "private" });
    const shown = await change("2027-03-15T18:00:00Z", { status: "cancelled" });
    // Withdrawn: the series takes place there again.
    await change("2027-03-22T18:00:00Z", { withdrawnAt: new Date() });

    expect(await db.publicEvents.listSeries([{ category: [category] }])).toMatchObject([
      {
        event: { id: seriesId, recurrence },
        changes: [{ id: shown, recurrenceId: "2027-03-15T18:00:00Z", status: "cancelled" }],
        hidden: ["2027-03-08T18:00:00Z"],
      },
    ]);
  });
});

describe("a series", () => {
  const seriesId = randomUUID();
  const category = randomUUID();
  const changes: string[] = [];
  beforeAll(async () => {
    await publish({
      id: seriesId,
      title: "Series",
      categories: [category],
      recurrence: { rules: ["FREQ=WEEKLY"], additional: [], excluded: [] },
      dates: ["2027-03-01T18:00:00Z"],
    });
    const change = (recurrenceId: string, title: string, dates?: string[]) =>
      publish({ seriesId, recurrenceId, title, categories: [category], ...(dates && { dates }) });
    changes.push(
      await change("2027-03-08T18:00:00Z", "Special"),
      await change("2026-01-05T18:00:00Z", "Series, long ago", []),
    );
  });

  test("brings its changes, also from before the stored window", async () => {
    const [series] = await db.publicEvents.listSeries([{ category: [category] }]);
    expect(series?.changes.map(({ id }) => id).sort()).toEqual(changes.toSorted());
    expect(series?.hidden).toEqual([]);
  });

  test("leaves out changes that do not match", async () => {
    expect(
      await db.publicEvents.listSeries([{ category: [category], q: ["series"] }]),
    ).toMatchObject([{ event: { id: seriesId }, hidden: ["2027-03-08T18:00:00Z"] }]);
  });

  test("can be missing when only a change matches", async () => {
    expect(
      await db.publicEvents.listSeries([{ category: [category], q: ["special"] }]),
    ).toMatchObject([{ event: null, changes: [{ id: changes[0], seriesId }], hidden: [] }]);
  });
});

describe("the list of occurrences", () => {
  test("goes through equal starts page by page without gaps", async () => {
    const category = randomUUID();
    const filters = [{ category: [category] }];
    for (let count = 0; count < 5; count++) {
      await publish({
        categories: [category],
        dates: ["2027-03-01T18:00:00Z", "2027-03-02T18:00:00Z"],
      });
    }
    const all = await db.publicEvents.listOccurrences({ filters, limit: 100 });
    expect(all.items).toHaveLength(10);

    const collected = [];
    let after;
    do {
      const page = await db.publicEvents.listOccurrences({ filters, limit: 3, after });
      collected.push(...page.items);
      after = page.next ?? undefined;
    } while (after);
    expect(collected).toEqual(all.items);
  });

  test("is limited in time to what takes place between two moments", async () => {
    const category = randomUUID();
    await publish({
      categories: [category],
      dates: ["2027-03-01T10:00:00Z", "2027-03-01T12:00:00Z", "2027-03-01T14:00:00Z"],
    });
    const starts = async (from: string, to: string) => {
      const { items } = await db.publicEvents.listOccurrences({
        filters: [{ category: [category] }],
        from: new Date(from),
        to: new Date(to),
        limit: 10,
      });
      return items.map(({ occurrence }) => occurrence.startsAt.slice(11, 16));
    };
    expect(await starts("2027-03-01T10:59:00Z", "2027-03-01T14:00:00Z")).toEqual([
      "10:00",
      "12:00",
    ]);
    expect(await starts("2027-03-01T11:00:00Z", "2027-03-01T14:01:00Z")).toEqual([
      "12:00",
      "14:00",
    ]);
  });
});

test("an event names its sources and keeps addresses out that are no web pages", async () => {
  const id = await publish({
    title: "",
    from: ["second", "open"],
    url: "javascript:alert(1)",
    dates: ["2027-03-08T18:00:00Z", "2027-03-01T18:00:00Z"],
  });
  const details = await db.publicEvents.get(id);
  expect(details).toMatchObject({
    event: { title: null, url: null },
    sources: ["Feed open", "Feed second"],
    occurrences: [{ startsAt: "2027-03-01T18:00:00Z" }, { startsAt: "2027-03-08T18:00:00Z" }],
  });
  expect(JSON.stringify(details)).not.toContain("secret.ics");
  const linked = await publish({ url: "https://example.org/a b" });
  expect((await db.publicEvents.get(linked))?.event.url).toBe("https://example.org/a%20b");
});

test("only places of public events that are still to come are listed", async () => {
  const { id: placeId } = await db.places.create({
    ...NO_ADDRESS,
    kind: "country",
    name: "Land",
    parentId: null,
    aliases: [],
  });
  const later = new Date("2031-01-01T10:00:00Z");
  expect(await db.publicEvents.listPlaceIds(later)).toEqual([]);
  await publish({ startsAt: later, placeId, visibility: "private" });
  expect(await db.publicEvents.listPlaceIds(later)).toEqual([]);
  await publish({ startsAt: later, placeId });
  await publish({ startsAt: later, placeId });
  expect(await db.publicEvents.listPlaceIds(later)).toEqual([placeId]);
  expect(await db.publicEvents.listPlaceIds(new Date("2032-01-01T00:00:00Z"))).toEqual([]);
});

test("categories are listed once, in alphabetical order and only if they are still to come", async () => {
  const later = new Date("2030-01-01T10:00:00Z");
  await publish({ startsAt: later, categories: ["Zirkus", "ausflug"] });
  await publish({ startsAt: later, categories: ["zirkus", "Ärzte"] });
  const categories = await db.publicEvents.listCategories(later);
  expect(categories.map((category) => category.toLowerCase())).toEqual([
    "ärzte",
    "ausflug",
    "zirkus",
  ]);
});

describe("published calendars", () => {
  const input = () => ({ slug: `c-${randomUUID()}`, name: "Jazz", ownerUnitId: units["city"]! });

  test("keep their link when everything else changes", async () => {
    const calendar = await db.publishedCalendars.create({ ...input(), filter: { q: ["jazz"] } });
    expect(await db.publishedCalendars.get(calendar.id)).toEqual(calendar);
    expect(await db.publishedCalendars.getEnabled(calendar.slug)).toEqual(calendar);

    const changes = { name: "Blues", filter: { q: ["blues"] } };
    expect(await db.publishedCalendars.update(calendar.id, changes)).toMatchObject({
      ...changes,
      id: calendar.id,
      slug: calendar.slug,
    });
    expect(await db.publishedCalendars.update(calendar.id, { enabled: false })).toMatchObject(
      changes,
    );
    expect(await db.publishedCalendars.getEnabled(calendar.slug)).toBeNull();
    expect(await db.publishedCalendars.list()).toHaveLength(1);

    expect(await db.publishedCalendars.delete(calendar.id)).toBe(true);
    expect(await db.publishedCalendars.get(calendar.id)).toBeNull();
  });

  test("refuse filters that are not understood and the name of the visitors' link", async () => {
    const wrong = { colour: ["red"] } as unknown as EventFilter;
    await expect(db.publishedCalendars.create({ ...input(), filter: wrong })).rejects.toThrow();
    await expect(
      db.publishedCalendars.create({ ...input(), slug: "events", filter: {} }),
    ).rejects.toThrow(ReservedSlugError);
  });
});
