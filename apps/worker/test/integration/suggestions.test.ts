import { randomUUID } from "node:crypto";

import { openDatabase, type Database } from "@calmeleon/db";
import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import { updateSuggestions } from "../../src/embeddings/update-suggestions.ts";

const MODEL = "fake";
const now = new Date("2027-02-01T12:00:00Z");
const MUSIC = [1, 0];
const SPORT = [0, 1];

let server: TestDatabase;
let database: Database;
let music: string;
let sport: string;
let userId: string;

beforeAll(async () => {
  server = await startTestDatabase();
  database = openDatabase({ url: server.url });
  const unit = async (slug: string) =>
    (await database.orgUnits.create({ slug, name: slug, parentId: null })).id;
  [music, sport, userId] = [await unit("music"), await unit("sport"), await server.addUser()];
});
afterAll(async () => {
  await database?.close();
  await server?.stop();
});
// All events count, so each test starts without any.
beforeEach(async () => {
  const events = await database.events.listAll();
  await database.events.withdraw(
    events.map(({ id }) => id),
    now,
  );
  for (const kind of ["unit", "category"] as const) {
    await database.suggestions.replaceOpen(kind, MODEL, []);
    await database.suggestionSettings.setLimits(kind, {
      isEnabled: true,
      requiredDecisions: 2,
      requiredPrecision: 0.9,
    });
  }
});

interface EventInput {
  vector: number[];
  unitId?: string;
  categories?: string[];
  /** The field that an editor corrected. */
  corrected?: "unitId" | "categories";
  day?: string;
}

/** An event with a vector, as if it had been published and had gone through the model. */
async function addEvent({
  vector,
  unitId,
  categories = [],
  corrected,
  day = "2027-03-01",
}: EventInput): Promise<string> {
  const id = randomUUID();
  const time = `${day}T18:00:00Z`;
  await server.execute(
    `INSERT INTO "Event" (id, title, "startsAt", "endsAt", "unitId", categories, "timeZone",
       "createdAt", "updatedAt") VALUES ($1, 'Event', $2, $2, $3, $4, 'UTC', now(), now())`,
    [id, time, unitId ?? null, categories],
  );
  await server.execute(
    `INSERT INTO "EventOccurrence" (id, "eventId", "startsAt", "endsAt")
     VALUES (gen_random_uuid(), $1, $2, $2)`,
    [id, time],
  );
  await database.eventEmbeddings.save(MODEL, [
    { eventId: id, textHash: id, vector: Float32Array.from(vector) },
  ]);
  if (corrected) {
    await database.eventCorrections.set({
      eventId: id,
      ...(corrected === "unitId"
        ? { field: corrected, value: unitId ?? null }
        : { field: corrected, value: categories }),
      sourceValue: null,
      editedById: null,
    });
  }
  return id;
}

const update = (done = new Map<string, string>()) =>
  updateSuggestions(database, MODEL, now, { signal: new AbortController().signal, done });
const open = async (kind: "unit" | "category") =>
  (await database.suggestions.listOpen(kind)).map(({ eventId, value }) => [eventId, value]);

/** Enough past decisions of both units that the suggestions would have got right. */
async function addGoodDecisions() {
  for (let times = 0; times < 2; times++) {
    await addEvent({ vector: MUSIC, unitId: music, corrected: "unitId" });
    await addEvent({ vector: SPORT, unitId: sport, corrected: "unitId" });
  }
}

test("events without a unit get that of similar events", async () => {
  await addGoodDecisions();
  const target = await addEvent({ vector: MUSIC });
  await addEvent({ vector: MUSIC, day: "2026-12-01" }); // It is over.

  expect(await update()).toContainEqual({
    kind: "unit",
    checked: 4,
    right: 4,
    isShown: true,
    open: 1,
  });
  expect(await open("unit")).toEqual([[target, music]]);
  const [suggestion] = await database.suggestions.listOpen("unit");
  expect(suggestion).toMatchObject({ model: MODEL, score: 1 });
  expect(suggestion!.basedOn).toHaveLength(2);
  expect(await database.suggestionSettings.get("unit")).toMatchObject({
    checked: 4,
    right: 4,
    checkedAt: now,
  });
});

test("nothing is suggested below the limits", async () => {
  await addGoodDecisions();
  await addEvent({ vector: MUSIC });
  const limits = { isEnabled: true, requiredDecisions: 5, requiredPrecision: 0.9 };
  await database.suggestionSettings.setLimits("unit", limits);
  await update();
  expect(await open("unit")).toEqual([]);

  await database.suggestionSettings.setLimits("unit", { ...limits, requiredDecisions: 4 });
  await update();
  expect(await open("unit")).toHaveLength(1);

  // Decisions against the suggestions bring the quality down, and the list becomes empty again.
  await addEvent({ vector: MUSIC, unitId: sport, corrected: "unitId" });
  await update();
  expect(await open("unit")).toEqual([]);
});

test("assignments by rules are examples, but not decisions", async () => {
  for (let times = 0; times < 5; times++) await addEvent({ vector: MUSIC, unitId: music });
  await addEvent({ vector: MUSIC });

  expect(await update()).toContainEqual({
    kind: "unit",
    checked: 0,
    right: 0,
    isShown: false,
    open: 0,
  });
});

test("a kind that is switched off loses its open suggestions", async () => {
  await addGoodDecisions();
  await addEvent({ vector: MUSIC });
  const done = new Map<string, string>();
  await update(done);
  expect(await open("unit")).toHaveLength(1);

  const limits = { requiredDecisions: 2, requiredPrecision: 0.9 };
  await database.suggestionSettings.setLimits("unit", { ...limits, isEnabled: false });
  await update(done);
  expect(await open("unit")).toEqual([]);

  await database.suggestionSettings.setLimits("unit", { ...limits, isEnabled: true });
  await update(done);
  expect(await open("unit")).toHaveLength(1);
});

test("with the same data, nothing is calculated again", async () => {
  await addGoodDecisions();
  const done = new Map<string, string>();
  expect(await update(done)).toHaveLength(2);
  expect(await update(done)).toEqual([]);
  await addEvent({ vector: MUSIC });
  expect(await update(done)).toHaveLength(2);
});

test("a rejected suggestion does not return", async () => {
  await addGoodDecisions();
  const target = await addEvent({ vector: MUSIC });
  await database.suggestionSettings.setLimits("unit", {
    isEnabled: true,
    requiredDecisions: 2,
    requiredPrecision: 0.5,
  });
  await update();
  const [suggestion] = await database.suggestions.listOpen("unit");
  expect(await database.suggestions.decide(suggestion!.id, "rejected", userId, now)).toBe(true);
  expect(await database.suggestions.decide(suggestion!.id, "accepted", userId, now)).toBe(false);

  // The refusal is one more decision, and one that was not right.
  expect(await update()).toContainEqual({
    kind: "unit",
    checked: 5,
    right: 4,
    isShown: true,
    open: 0,
  });
  expect(await open("unit")).toEqual([]);
  expect(await database.suggestions.listDecided("unit")).toContainEqual(
    expect.objectContaining({ eventId: target, status: "rejected", decidedById: userId }),
  );
});

test("categories: an event keeps its other suggestions after one was accepted", async () => {
  for (let times = 0; times < 3; times++) {
    await addEvent({ vector: MUSIC, categories: ["Music", "Course"], corrected: "categories" });
  }
  const target = await addEvent({ vector: MUSIC });
  const cleared = await addEvent({ vector: MUSIC, corrected: "categories" });
  await addEvent({ vector: MUSIC, categories: ["Other"] });
  await update();
  expect((await open("category")).toSorted()).toEqual([
    [target, "Course"],
    [target, "Music"],
  ]);
  expect((await open("category")).flat()).not.toContain(cleared);

  const accepted = (await database.suggestions.listOpen("category")).find(
    ({ value }) => value === "Music",
  );
  await database.suggestions.decide(accepted!.id, "accepted", userId, now);
  await database.events.update(target, { categories: ["Music"] });
  await update();
  expect(await open("category")).toEqual([[target, "Course"]]);
});

test("a suggestion for an event that is gone is not stored", async () => {
  const target = await addEvent({ vector: MUSIC });
  const input = { value: music, score: 0.8, basedOn: [] };
  const wanted = [
    { ...input, eventId: randomUUID() },
    { ...input, eventId: target },
  ];

  expect(await database.suggestions.replaceOpen("unit", MODEL, wanted)).toBe(true);
  expect(await database.suggestions.replaceOpen("unit", MODEL, wanted.slice(1))).toBe(false);
  expect(await open("unit")).toEqual([[target, music]]);
  expect(await database.suggestions.replaceOpen("unit", MODEL, [wanted[0]!])).toBe(true);
  expect(await open("unit")).toEqual([]);
});
