import { randomUUID } from "node:crypto";

import { type Access, AccessDeniedError, createAccess } from "@calmeleon/core";
import { type Database, openDatabase } from "@calmeleon/db";
import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";
import { publishEvents } from "@calmeleon/pipeline";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import { NotFoundError } from "../../src/server/errors.ts";
import { correctEvent, getEventDetails } from "../../src/server/events.ts";
import {
  decideSuggestion,
  listSuggestions,
  listSuggestionStates,
  setSuggestionLimits,
} from "../../src/server/suggestions.ts";
import { addSuggestions, showSuggestions } from "../support/suggestions.ts";

const now = new Date("2027-02-01T12:00:00Z");

let server: TestDatabase;
let db: Database;
let admin: Access;
let units: { music: string; sport: string };
let eventId: string;
let similarId: string;

beforeAll(async () => {
  server = await startTestDatabase();
  db = openDatabase({ url: server.url });
  const unit = async (slug: string) =>
    (await db.orgUnits.create({ slug, name: slug, parentId: null })).id;
  units = { music: await unit("music"), sport: await unit("sport") };
  admin = await accessOf([], true);
});
afterAll(async () => {
  await db?.close();
  await server?.stop();
});
beforeEach(async () => {
  for (const { id } of await db.sources.list()) await db.sources.delete(id);
  await publishEvents(db, now);
  await showSuggestions(db);
  ({ eventId, similarId } = await addSuggestions(db, units.music));
});

const accessOf = async (unitIds: string[], isAdmin = false) =>
  createAccess({ userId: await server.addUser(), isAdmin, unitIds });

/** What is suggested for the only event, by value. */
async function suggested(access = admin) {
  const { items } = await listSuggestions(db, access, 50);
  return new Map(items.flatMap(({ suggestions }) => suggestions.map((row) => [row.value, row])));
}
const idOf = async (value: string) => (await suggested()).get(value)!.id;

test("lists what is suggested for an event, with the similar events", async () => {
  const { items, count } = await listSuggestions(db, admin, 50);

  expect(count).toBe(1);
  expect(items).toMatchObject([
    {
      event: { id: eventId, title: "Offene Orchesterprobe" },
      suggestions: [
        {
          kind: "unit",
          value: units.music,
          basedOn: [{ id: similarId, title: "Probe des Orchesters" }],
          others: 0,
        },
        { kind: "category", value: "Musik" },
        { kind: "category", value: "Probe" },
      ],
    },
  ]);
  expect(await listSuggestions(db, admin, 0)).toEqual({ items: [], count: 1 });
});

test("an accepted unit is a correction that survives the next run", async () => {
  await decideSuggestion(
    db,
    admin,
    { suggestionId: await idOf(units.music), verdict: "accepted" },
    now,
  );
  await publishEvents(db, now);

  const details = (await getEventDetails(db, admin, eventId))!;
  expect(details.event.unitId).toBe(units.music);
  expect(details.corrected).toMatchObject([
    { field: "unitId", source: null, own: { value: units.music } },
  ]);
  expect(details.changes.map(({ entry }) => entry.action).toSorted()).toEqual([
    "event.corrected",
    "suggestion.accepted",
  ]);
  expect([...(await suggested()).keys()]).toEqual(["Musik", "Probe"]);
  expect(await db.suggestions.countDecided("unit")).toMatchObject({ accepted: 1 });
});

test("accepted categories are added to each other", async () => {
  for (const value of ["Musik", "Probe"]) {
    await decideSuggestion(
      db,
      admin,
      { suggestionId: await idOf(value), verdict: "accepted" },
      now,
    );
  }
  expect((await db.events.get(eventId))!.categories).toEqual(["Musik", "Probe"]);
});

test("a rejected suggestion changes nothing but is remembered", async () => {
  const suggestionId = await idOf("Musik");
  await decideSuggestion(db, admin, { suggestionId, verdict: "rejected" }, now);

  expect((await db.events.get(eventId))!.categories).toEqual([]);
  expect([...(await suggested()).keys()]).toEqual([units.music, "Probe"]);
  expect(await db.suggestions.get(suggestionId)).toMatchObject({
    status: "rejected",
    decidedById: admin.userId,
    decidedAt: now,
  });
  await expect(
    decideSuggestion(db, admin, { suggestionId, verdict: "accepted" }, now),
  ).rejects.toThrow(NotFoundError);
});

test("only people who may edit the event see and decide its suggestions", async () => {
  const music = await accessOf([units.music]);
  const suggestionId = await idOf("Musik");
  // The event has no unit yet, so it is a matter for admins.
  expect(await listSuggestions(db, music, 50)).toEqual({ items: [], count: 0 });
  for (const verdict of ["accepted", "rejected"] as const) {
    await expect(decideSuggestion(db, music, { suggestionId, verdict }, now)).rejects.toThrow(
      AccessDeniedError,
    );
  }
  expect(await db.suggestions.get(suggestionId)).toMatchObject({ status: "open" });

  // In another unit, its editors see the suggestions, but not the event of the first unit.
  await correctEvent(db, admin, { eventId, values: { unitId: units.sport } }, now);
  const sport = await accessOf([units.sport]);
  expect((await suggested(sport)).get("Musik")).toMatchObject({ basedOn: [], others: 1 });
  expect(await listSuggestions(db, music, 50)).toEqual({ items: [], count: 0 });
  await decideSuggestion(db, sport, { suggestionId, verdict: "accepted" }, now);
  // Nobody can give an event to a unit without rights there.
  await expect(
    decideSuggestion(
      db,
      sport,
      { suggestionId: await idOf(units.music), verdict: "accepted" },
      now,
    ),
  ).rejects.toThrow(AccessDeniedError);
  expect((await db.events.get(eventId))!.unitId).toBe(units.sport);
  expect(await db.suggestions.get(await idOf(units.music))).toMatchObject({ status: "open" });
});

test("a kind is hidden when it is switched off or below its limits", async () => {
  const limits = { isEnabled: true, requiredDecisions: 200, requiredPrecision: 0.9 };
  await setSuggestionLimits(db, admin, { ...limits, kind: "unit", isEnabled: false });
  await setSuggestionLimits(db, admin, { ...limits, kind: "category", requiredDecisions: 251 });
  expect(await suggested()).toEqual(new Map());
  expect(await listSuggestionStates(db, admin)).toMatchObject([
    { kind: "unit", isEnabled: false, isShown: false, checked: 250, right: 240 },
    { kind: "category", isEnabled: true, isShown: false, requiredDecisions: 251 },
    { kind: "duplicate", isEnabled: true, isShown: true },
  ]);

  await setSuggestionLimits(db, admin, { ...limits, kind: "category", requiredPrecision: 0.96 });
  expect([...(await suggested()).keys()]).toEqual(["Musik", "Probe"]);
  await setSuggestionLimits(db, admin, { ...limits, kind: "category", requiredPrecision: 0.97 });
  expect(await suggested()).toEqual(new Map());

  const log = await db.auditLog.listByTarget("SuggestionSetting", "unit");
  expect(log.at(-1)).toMatchObject({
    action: "suggestion.settings-changed",
    details: { isEnabled: "false" },
  });
});

test("counts the duplicates that only the model found, and switches them off", async () => {
  const [first, second] = await db.sourceEvents.listPresent();
  await db.matchDecisions.decide({
    sourceEventIds: [first!.id, second!.id],
    verdict: "same",
    reason: "meaning",
    decidedById: null,
  });
  expect((await listSuggestionStates(db, admin)).at(-1)).toMatchObject({
    kind: "duplicate",
    isShown: true,
    accepted: 1,
    rejected: 0,
  });
  await setSuggestionLimits(db, admin, { kind: "duplicate", isEnabled: false });
  expect((await listSuggestionStates(db, admin)).at(-1)).toMatchObject({ isShown: false });
  await setSuggestionLimits(db, admin, { kind: "duplicate", isEnabled: true });
});

test("only admins see and change the settings", async () => {
  const editor = await accessOf([units.music]);
  await expect(listSuggestionStates(db, editor)).rejects.toThrow(AccessDeniedError);
  await expect(
    setSuggestionLimits(db, editor, {
      kind: "unit",
      isEnabled: true,
      requiredDecisions: 1,
      requiredPrecision: 0,
    }),
  ).rejects.toThrow(AccessDeniedError);
});

test("a suggestion that is gone, or whose unit was deleted, cannot be accepted", async () => {
  const verdict = "accepted";
  await expect(
    decideSuggestion(db, admin, { suggestionId: randomUUID(), verdict }, now),
  ).rejects.toThrow(NotFoundError);

  const gone = await db.orgUnits.create({ slug: "gone", name: "Gone", parentId: null });
  await db.suggestions.replaceOpen("unit", "model", [
    { eventId, value: gone.id, score: 1, basedOn: [] },
  ]);
  const suggestionId = await idOf(gone.id);
  await db.orgUnits.delete(gone.id);
  expect([...(await suggested()).keys()]).not.toContain(gone.id);
  await expect(decideSuggestion(db, admin, { suggestionId, verdict }, now)).rejects.toThrow(
    NotFoundError,
  );
  expect(await db.suggestions.get(suggestionId)).toMatchObject({ status: "open" });
});
