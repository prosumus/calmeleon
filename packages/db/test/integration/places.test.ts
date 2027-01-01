import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, expect, test } from "vitest";

import { type Database, openDatabase, type PlaceInput } from "../../src/index.ts";
import { startTestDatabase, type TestDatabase } from "../support/test-database.ts";

let server: TestDatabase;
let db: Database;

beforeAll(async () => {
  server = await startTestDatabase();
  db = openDatabase({ url: server.url });
});
afterAll(async () => {
  await db?.close();
  await server?.stop();
});

const add = (
  kind: PlaceInput["kind"],
  parentId: string | null,
  changes: Partial<PlaceInput> = {},
) =>
  db.places.create({
    kind,
    parentId,
    name: `test-${randomUUID()}`,
    aliases: [],
    address: null,
    mapUrl: null,
    latitude: null,
    longitude: null,
    ...changes,
  });

test("places are created, read, changed and deleted", async () => {
  const country = await add("country", null);
  const city = await add("city", country.id, { aliases: ["Town"] });
  const building = await add("building", city.id, {
    address: "Markt 1",
    latitude: 50.5,
    longitude: -11.25,
  });
  expect(await db.places.get(building.id)).toEqual(building);
  expect(await db.places.list()).toEqual(expect.arrayContaining([country, city, building]));
  expect(await db.places.update(building.id, { aliases: ["Hall"] })).toMatchObject({
    aliases: ["Hall"],
    address: "Markt 1",
  });
  expect((await db.places.listSubtreeIds(country.id)).toSorted()).toEqual(
    [country.id, city.id, building.id].toSorted(),
  );

  await expect(db.places.delete(city.id)).rejects.toMatchObject({ sqlState: "23001" });
  expect(await db.places.delete(building.id)).toBe(true);
  expect(await db.places.get(building.id)).toBeNull();
  expect(await db.places.delete(building.id)).toBe(false);
  expect(await db.places.listSubtreeIds(building.id)).toEqual([]);
});

test("names are unique below one parent, also at the top", async () => {
  const country = await add("country", null);
  const [first, second] = [await add("city", country.id), await add("city", country.id)];
  await add("building", first.id, { name: "Town hall" });
  await add("building", second.id, { name: "Town hall" });
  const taken = { sqlState: "23505" };
  await expect(add("building", first.id, { name: "Town hall" })).rejects.toMatchObject(taken);
  await expect(add("country", null, { name: country.name })).rejects.toMatchObject(taken);
});

test("the database refuses what cannot be", async () => {
  const country = await add("country", null);
  const invalid = { sqlState: "23514" };
  await expect(add("city", null)).rejects.toMatchObject(invalid);
  await expect(add("country", country.id)).rejects.toMatchObject(invalid);
  for (const position of [
    { latitude: 50, longitude: null },
    { latitude: null, longitude: 11 },
    { latitude: 91, longitude: 11 },
    { latitude: 50, longitude: 181 },
  ]) {
    await expect(add("city", country.id, position)).rejects.toMatchObject(invalid);
  }
});

test("there is one decision for a text", async () => {
  const country = await add("country", null);
  const input = { text: "hall", original: "Hall", placeId: null, decidedById: null };
  const first = await db.placeDecisions.decide(input);
  const second = await db.placeDecisions.decide({ ...input, placeId: country.id });
  expect(second).toMatchObject({ id: first.id, placeId: country.id });
  expect(await db.placeDecisions.list()).toEqual([second]);
  expect(await db.placeDecisions.get(first.id)).toEqual(second);

  // It means nothing without its place.
  await db.places.delete(country.id);
  expect(await db.placeDecisions.list()).toEqual([]);
  expect(await db.placeDecisions.delete(first.id)).toBe(false);
});
