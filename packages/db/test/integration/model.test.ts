import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, expect, test } from "vitest";

import { createClient, type Client } from "../../src/client.ts";
import { createSourceEventRepository } from "../../src/source-events.ts";
import { createSourceRepository } from "../../src/sources.ts";
import { sourceEvent } from "../support/events.ts";
import { startTestDatabase, type TestDatabase } from "../support/test-database.ts";

// Keys, checks and cascades of the models that have no repository yet.

let server: TestDatabase;
let client: Client;

beforeAll(async () => {
  server = await startTestDatabase();
  client = createClient({ url: server.url });
});
afterAll(async () => {
  await client?.close();
  await server?.stop();
});

const UNIQUE_VIOLATION = { sqlState: "23505" };
const CHECK_VIOLATION = { sqlState: "23514" };

const db = () => client.orm.public;
const createUser = () => db().User.create({ name: "Editor", email: `${randomUUID()}@example.org` });
const createUnit = () =>
  db().OrgUnit.create({ slug: `test-${randomUUID()}`, name: "Unit", parentId: null });

const concert = {
  title: "Concert",
  categories: ["Music"],
  startsAt: new Date("2027-03-28T17:00:00Z"),
  endsAt: new Date("2027-03-28T19:00:00Z"),
  timeZone: "Europe/Berlin",
};
const createEvent = (changes = {}) => db().Event.create({ ...concert, ...changes });

async function createSourceEvents() {
  const unit = await createUnit();
  const source = await createSourceRepository(client).create({
    slug: unit.slug,
    name: "Feed",
    url: "https://example.org/feed.ics",
    ownerUnitId: unit.id,
  });
  const events = createSourceEventRepository(client);
  const store = (uid: string) =>
    events.upsert({ sourceId: source.id, event: sourceEvent({ uid }), contentHash: "1" });
  return { source, first: await store("a"), second: await store("b") };
}

test("an all-day event has dates, and only an all-day event", async () => {
  const dates = { startsOn: "2027-03-28", endsOn: "2027-03-29" };

  expect(await createEvent({ allDay: true, ...dates })).toMatchObject(dates);
  await expect(createEvent({ allDay: true })).rejects.toMatchObject(CHECK_VIOLATION);
  await expect(createEvent(dates)).rejects.toMatchObject(CHECK_VIOLATION);
});

test("an event does not end before it starts", async () => {
  await expect(createEvent({ endsAt: new Date(0) })).rejects.toMatchObject(CHECK_VIOLATION);
});

test("a changed occurrence belongs to a series and disappears with it", async () => {
  const series = await createEvent({
    recurrence: { rules: ["FREQ=WEEKLY"], additional: [], excluded: [] },
  });
  const exception = { seriesId: series.id, recurrenceId: "2027-04-04T16:00:00Z" };
  const occurrence = await createEvent(exception);

  await expect(createEvent(exception)).rejects.toMatchObject(UNIQUE_VIOLATION);
  await expect(createEvent({ seriesId: series.id })).rejects.toMatchObject(CHECK_VIOLATION);

  await db().Event.where({ id: series.id }).deleteFirst();
  expect(await db().Event.first({ id: occurrence.id })).toBeNull();
});

test("what belongs to an event disappears with it; its source events stay", async () => {
  const { first } = await createSourceEvents();
  const event = await createEvent();
  const eventId = event.id;
  const { startsAt, endsAt } = concert;
  await createSourceEventRepository(client).assign([{ id: first.id, eventId }]);
  await db().EventOccurrence.create({ eventId, startsAt, endsAt });
  await db().EventCorrection.create({ eventId, field: "title", value: "Jazz concert" });
  const embedding = await db().EventEmbedding.create({
    eventId,
    model: "test",
    textHash: "1",
    vector: [0.5, -0.25],
  });
  expect(embedding.vector).toEqual([0.5, -0.25]);
  await db().Suggestion.create({
    eventId,
    kind: "category",
    value: "Jazz",
    score: 0.9,
    model: "test",
    basedOn: [randomUUID()],
  });

  await db().Event.where({ id: eventId }).deleteFirst();

  expect(await db().EventOccurrence.where({ eventId }).all()).toEqual([]);
  expect(await db().EventCorrection.where({ eventId }).all()).toEqual([]);
  expect(await db().EventEmbedding.where({ eventId }).all()).toEqual([]);
  expect(await db().Suggestion.where({ eventId }).all()).toEqual([]);
  expect(await db().SourceEvent.first({ id: first.id })).toMatchObject({ eventId: null });
});

test("an event has one correction per field, which may clear the field", async () => {
  const { id: eventId } = await createEvent();
  const correction = { eventId, field: "location", value: null, sourceValue: "Town hall" };

  expect(await db().EventCorrection.create(correction)).toMatchObject(correction);
  await expect(db().EventCorrection.create(correction)).rejects.toMatchObject(UNIQUE_VIOLATION);
});

test("there is one decision per pair of source events", async () => {
  const { source, first, second } = await createSourceEvents();
  const [firstId = "", secondId = ""] = [first.id, second.id].toSorted();
  const verdict = "same" as const;
  await db().MatchDecision.create({ firstId, secondId, verdict });

  await expect(
    db().MatchDecision.create({ firstId, secondId, verdict: "different" }),
  ).rejects.toMatchObject(UNIQUE_VIOLATION);
  await expect(
    db().MatchDecision.create({ firstId: secondId, secondId: firstId, verdict }),
  ).rejects.toMatchObject(CHECK_VIOLATION);

  await createSourceRepository(client).delete(source.id);
  expect(await db().MatchDecision.where({ firstId }).all()).toEqual([]);
});

test("a pair is possibly the same only once, and goes with its source events", async () => {
  const { source, first, second } = await createSourceEvents();
  const [firstId = "", secondId = ""] = [first.id, second.id].toSorted();
  const pair = { firstId, secondId, reason: "rule", rule: "Similar", similarity: 0.9 } as const;
  await db().PossibleDuplicate.create(pair);

  await expect(db().PossibleDuplicate.create(pair)).rejects.toMatchObject(UNIQUE_VIOLATION);
  await expect(
    db().PossibleDuplicate.create({ ...pair, firstId: secondId, secondId: firstId }),
  ).rejects.toMatchObject(CHECK_VIOLATION);

  await createSourceRepository(client).delete(source.id);
  expect(await db().PossibleDuplicate.where({ firstId }).all()).toEqual([]);
});

test("a finished sync run has an end, a running one has none", async () => {
  const { source } = await createSourceEvents();
  const startedAt = new Date("2027-01-01T10:00:00Z");
  const run = await db().SyncRun.create({ sourceId: source.id, startedAt });
  expect(run).toMatchObject({ outcome: "running", finishedAt: null, received: 0 });

  const finish = (changes: { finishedAt?: Date }) =>
    db()
      .SyncRun.where({ id: run.id })
      .updateFirst({ outcome: "failed", ...changes });
  await expect(finish({})).rejects.toMatchObject(CHECK_VIOLATION);
  expect(await finish({ finishedAt: startedAt })).toMatchObject({ outcome: "failed" });
});

test("rule sets are numbered, and only one is active", async () => {
  const create = (status: "draft" | "active") =>
    db().RuleSet.create({ document: { version: 1 }, status });
  const [first, second] = [await create("active"), await create("draft")];

  expect(second.version).toBeGreaterThan(first.version);
  await expect(create("active")).rejects.toMatchObject(UNIQUE_VIOLATION);
});

test("a published calendar keeps its filter and has a unique link", async () => {
  const unit = await createUnit();
  const calendar = {
    slug: unit.slug,
    name: "Music",
    ownerUnitId: unit.id,
    filter: { category: ["Music"] },
  };

  expect(await db().PublishedCalendar.create(calendar)).toMatchObject({
    ...calendar,
    enabled: true,
  });
  await expect(db().PublishedCalendar.create(calendar)).rejects.toMatchObject(UNIQUE_VIOLATION);
});

test("a user has one right per unit, which ends with the user or the unit", async () => {
  const [admin, editor] = [await createUser(), await createUser()];
  const [first, second] = [await createUnit(), await createUnit()];
  const grant = (unitId: string) =>
    db().UnitMembership.create({ userId: editor.id, unitId, grantedById: admin.id });
  const rights = () => db().UnitMembership.where({ userId: editor.id }).all();
  await grant(first.id);
  await grant(second.id);
  await expect(grant(first.id)).rejects.toMatchObject(UNIQUE_VIOLATION);

  await db().OrgUnit.where({ id: first.id }).deleteFirst();
  await db().User.where({ id: admin.id }).deleteFirst();
  expect(await rights()).toMatchObject([{ unitId: second.id, grantedById: null }]);

  await db().User.where({ id: editor.id }).deleteFirst();
  expect(await rights()).toEqual([]);
});

test("a deleted user loses access, but what they did stays", async () => {
  const user = await createUser();
  expect(user).toMatchObject({ role: "user", emailVerified: false });
  const expiresAt = new Date("2027-02-01T00:00:00Z");
  const userId = user.id;
  await db().Session.create({ userId, token: randomUUID(), expiresAt });
  await db().ApiToken.create({ userId, name: "Script", tokenHash: randomUUID() });
  const entry = await db().AuditLog.create({
    actorId: userId,
    action: "source.create",
    targetType: "Source",
    targetId: randomUUID(),
  });

  await db().User.where({ id: userId }).deleteFirst();

  expect(await db().Session.where({ userId }).all()).toEqual([]);
  expect(await db().ApiToken.where({ userId }).all()).toEqual([]);
  expect(await db().AuditLog.first({ id: entry.id })).toEqual({ ...entry, actorId: null });
});
