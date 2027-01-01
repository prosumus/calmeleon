import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { openDatabase, OrgUnitCycleError, type Database } from "../../src/index.ts";
import { sourceEvent } from "../support/events.ts";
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

const UNIQUE_VIOLATION = { sqlState: "23505" };
const CHECK_VIOLATION = { sqlState: "23514" };
const RESTRICT_VIOLATION = { sqlState: "23001" };

const slug = () => `test-${randomUUID()}`;
const createUnit = (parentId: string | null = null) =>
  db.orgUnits.create({ slug: slug(), name: "Unit", parentId });

async function createSource() {
  const owner = await createUnit();
  return db.sources.create({
    slug: slug(),
    name: "City feed",
    url: "https://example.org/feed.ics",
    ownerUnitId: owner.id,
  });
}

describe("organisation units", () => {
  test("are created, read, changed and deleted", async () => {
    const parent = await createUnit();
    const unit = await createUnit(parent.id);
    expect(await db.orgUnits.get(unit.id)).toEqual(unit);
    expect(await db.orgUnits.list()).toEqual(expect.arrayContaining([parent, unit]));

    const renamed = await db.orgUnits.update(unit.id, { name: "Music" });
    expect(renamed).toMatchObject({ id: unit.id, name: "Music", parentId: parent.id });

    expect(await db.orgUnits.delete(unit.id)).toBe(true);
    expect(await db.orgUnits.get(unit.id)).toBeNull();
  });

  test("that do not exist are reported", async () => {
    const id = randomUUID();
    const parent = await createUnit();

    expect(await db.orgUnits.get(id)).toBeNull();
    expect(await db.orgUnits.update(id, { name: "New" })).toBeNull();
    expect(await db.orgUnits.update(id, { parentId: parent.id })).toBeNull();
    expect(await db.orgUnits.delete(id)).toBe(false);
    expect(await db.orgUnits.listSubtreeIds(id)).toEqual([]);
  });

  test("share a slug only below different parents", async () => {
    const [first, second] = [await createUnit(), await createUnit()];
    const input = { slug: "music", name: "Music" };
    await db.orgUnits.create({ ...input, parentId: first.id });
    await db.orgUnits.create({ ...input, parentId: second.id });

    await expect(db.orgUnits.create({ ...input, parentId: first.id })).rejects.toMatchObject(
      UNIQUE_VIOLATION,
    );
    await expect(
      db.orgUnits.create({ slug: first.slug, name: "Root", parentId: null }),
    ).rejects.toMatchObject(UNIQUE_VIOLATION);
  });

  test.each(["", "Music", "a/b", "-a", "a--b"])("refuse the slug %o", async (invalid) => {
    await expect(
      db.orgUnits.create({ slug: invalid, name: "Unit", parentId: null }),
    ).rejects.toMatchObject(CHECK_VIOLATION);
  });

  test("know everything below them", async () => {
    const root = await createUnit();
    const child = await createUnit(root.id);
    const grandchild = await createUnit(child.id);
    const sibling = await createUnit(root.id);

    const ids = await db.orgUnits.listSubtreeIds(root.id);
    expect(ids.toSorted()).toEqual([root.id, child.id, grandchild.id, sibling.id].toSorted());
    expect(await db.orgUnits.listSubtreeIds(sibling.id)).toEqual([sibling.id]);
  });

  test("move in the tree, but never below themselves", async () => {
    const root = await createUnit();
    const child = await createUnit(root.id);
    const grandchild = await createUnit(child.id);

    await expect(db.orgUnits.update(root.id, { parentId: grandchild.id })).rejects.toBeInstanceOf(
      OrgUnitCycleError,
    );
    await expect(db.orgUnits.update(root.id, { parentId: root.id })).rejects.toBeInstanceOf(
      OrgUnitCycleError,
    );

    expect(await db.orgUnits.update(grandchild.id, { parentId: root.id })).toMatchObject({
      parentId: root.id,
    });
    expect(await db.orgUnits.update(child.id, { parentId: null })).toMatchObject({
      parentId: null,
    });
  });

  test("do not form a cycle when two are moved at the same time", async () => {
    const [first, second] = [await createUnit(), await createUnit()];

    const results = await Promise.allSettled([
      db.orgUnits.update(first.id, { parentId: second.id }),
      db.orgUnits.update(second.id, { parentId: first.id }),
    ]);

    expect(results.map(({ status }) => status).toSorted()).toEqual(["fulfilled", "rejected"]);
  });

  test("stay while something belongs to them", async () => {
    const parent = await createUnit();
    await createUnit(parent.id);
    const source = await createSource();

    await expect(db.orgUnits.delete(parent.id)).rejects.toMatchObject(RESTRICT_VIOLATION);
    await expect(db.orgUnits.delete(source.ownerUnitId!)).rejects.toMatchObject(RESTRICT_VIOLATION);
  });
});

describe("sources", () => {
  test("are created with defaults, read, changed and deleted", async () => {
    const source = await createSource();
    expect(source).toMatchObject({
      enabled: true,
      intervalMinutes: 60,
      priority: 0,
      timeZone: "Europe/Berlin",
      defaultUnitId: null,
      etag: null,
      publishPermission: null,
    });
    expect(await db.sources.get(source.id)).toEqual(source);
    expect(await db.sources.getBySlug(source.slug)).toEqual(source);
    expect(await db.sources.list()).toContainEqual(source);

    const changes = { enabled: false, etag: '"abc"', timeZone: "Europe/Vienna" };
    expect(await db.sources.update(source.id, changes)).toMatchObject(changes);

    expect(await db.sources.delete(source.id)).toBe(true);
    expect(await db.sources.get(source.id)).toBeNull();
    expect(await db.sources.delete(source.id)).toBe(false);
  });

  test("have a unique slug and a positive interval", async () => {
    const { slug: taken, ownerUnitId, id } = await createSource();
    const input = { slug: taken, name: "Other", url: "https://example.org/b.ics", ownerUnitId };

    await expect(db.sources.create(input)).rejects.toMatchObject(UNIQUE_VIOLATION);
    await expect(db.sources.update(id, { intervalMinutes: 0 })).rejects.toMatchObject(
      CHECK_VIOLATION,
    );
  });
});

describe("source events", () => {
  const store = (sourceId: string, changes = {}, contentHash = "1") =>
    db.sourceEvents.upsert({ sourceId, event: sourceEvent(changes), contentHash });

  test("come back as delivered", async () => {
    const source = await createSource();
    const event = sourceEvent({ title: "Café „Größe“ 🎷\nsecond line" });
    const stored = await db.sourceEvents.upsert({ sourceId: source.id, event, contentHash: "1" });

    expect(stored).toMatchObject({ sourceId: source.id, event, removedAt: null, eventId: null });
    expect(await db.sourceEvents.get(stored.id)).toEqual(stored);
    expect(await db.sourceEvents.get(randomUUID())).toBeNull();
  });

  test("are replaced by a later delivery instead of stored twice", async () => {
    const source = await createSource();
    const first = await store(source.id);
    const second = await store(source.id, { title: "New title" }, "2");

    expect(second).toMatchObject({ id: first.id, contentHash: "2", createdAt: first.createdAt });
    expect(second.event.title).toBe("New title");
    expect(await db.sourceEvents.listBySource(source.id)).toEqual([second]);
  });

  test("are kept apart by source, UID and RECURRENCE-ID", async () => {
    const [source, other] = [await createSource(), await createSource()];
    const exception = { recurrenceId: "2027-04-04T16:00:00Z", recurrence: null };
    await store(source.id);
    await store(source.id, exception);
    await store(source.id, exception);
    await store(source.id, { uid: "a@example.org" });
    await store(other.id);

    const events = await db.sourceEvents.listBySource(source.id);
    expect(events.map(({ event }) => [event.uid, event.recurrenceId])).toEqual([
      ["a@example.org", null],
      ["concert@example.org", null],
      ["concert@example.org", "2027-04-04T16:00:00Z"],
    ]);
  });

  test("are marked as removed once, until they are delivered again", async () => {
    const source = await createSource();
    const { id } = await store(source.id);
    const removedAt = new Date("2027-01-05T10:00:00Z");

    expect(await db.sourceEvents.markRemoved([id], removedAt)).toBe(1);
    expect(await db.sourceEvents.markRemoved([id], new Date("2027-01-06T10:00:00Z"))).toBe(0);
    expect(await db.sourceEvents.get(id)).toMatchObject({ removedAt });
    expect(await db.sourceEvents.markRemoved([], removedAt)).toBe(0);

    expect(await store(source.id)).toMatchObject({ id, removedAt: null });
  });

  test("are listed without removed ones, coming ones first", async () => {
    const source = await createSource();
    const add = (uid: string, startsAt: string, changes = {}) =>
      store(source.id, {
        uid,
        recurrence: null,
        time: { allDay: false, startsAt, endsAt: startsAt, timeZone: "UTC" },
        ...changes,
      });
    await add("past", "2026-12-31T20:00:00Z");
    await add("late", "2027-03-01T20:00:00Z");
    await add("today", "", {
      time: { allDay: true, startsOn: "2027-01-01", endsOn: "2027-01-02" },
    });
    await add("series", "2020-01-01T20:00:00Z", {
      recurrence: { rules: ["FREQ=WEEKLY"], additional: [], excluded: [] },
    });
    const { id } = await add("removed", "2027-02-01T20:00:00Z");
    await db.sourceEvents.markRemoved([id], new Date());

    const from = new Date("2027-01-01T12:00:00Z");
    const list = async (limit: number) =>
      (await db.sourceEvents.listPresentBySource(source.id, { from, limit })).map(
        ({ event }) => event.uid,
      );
    expect(await list(10)).toEqual(["series", "today", "late", "past"]);
    expect(await list(2)).toEqual(["series", "today"]);
    expect(await db.sourceEvents.countPresentBySource(source.id)).toBe(4);
    expect(await db.sourceEvents.countPresentBySource(randomUUID())).toBe(0);
  });

  test("disappear together with their source", async () => {
    const source = await createSource();
    const { id } = await store(source.id);
    await db.sources.delete(source.id);

    expect(await db.sourceEvents.get(id)).toBeNull();
  });
});

describe("a transaction", () => {
  test("keeps all writes or none", async () => {
    const failed = slug();
    await expect(
      db.transaction(async (tx) => {
        const unit = await tx.orgUnits.create({ slug: failed, name: "Unit", parentId: null });
        await tx.orgUnits.update(
          (await tx.orgUnits.create({ slug: "a", name: "A", parentId: unit.id })).id,
          {
            parentId: unit.id,
          },
        );
        throw new Error("stop");
      }),
    ).rejects.toThrow("stop");
    expect((await db.orgUnits.list()).map((unit) => unit.slug)).not.toContain(failed);

    const unit = await db.transaction((tx) =>
      tx.orgUnits.create({ slug: slug(), name: "Unit", parentId: null }),
    );
    expect(await db.orgUnits.get(unit.id)).toEqual(unit);
  });
});

describe("sync runs", () => {
  test("are started, finished and listed with the newest first", async () => {
    const source = await createSource();
    const [first, second] = [new Date("2027-01-01T10:00:00Z"), new Date("2027-01-01T11:00:00Z")];
    const older = await db.syncRuns.start(source.id, first);
    expect(older).toMatchObject({ outcome: "running", finishedAt: null });
    const finished = await db.syncRuns.finish(older.id, { outcome: "unchanged" }, second);
    const newer = await db.syncRuns.start(source.id, second);

    expect(finished).toMatchObject({ id: older.id, outcome: "unchanged", finishedAt: second });
    expect(await db.syncRuns.listBySource(source.id)).toEqual([newer, finished]);
    expect(await db.syncRuns.listBySource(source.id, 1)).toEqual([newer]);
  });

  test("are given as the latest of each source", async () => {
    const [source, without] = [await createSource(), await createSource()];
    await db.syncRuns.start(source.id, new Date("2027-01-01T10:00:00Z"));
    const latest = await db.syncRuns.start(source.id, new Date("2027-01-01T11:00:00Z"));

    const runs = await db.syncRuns.listLatest();
    expect(runs.filter(({ sourceId }) => sourceId === source.id)).toEqual([latest]);
    expect(runs.map(({ sourceId }) => sourceId)).not.toContain(without.id);
  });

  test("that never ended are closed by the next one", async () => {
    const source = await createSource();
    await db.syncRuns.start(source.id, new Date("2027-01-01T10:00:00Z"));
    await db.syncRuns.start(source.id, new Date("2027-01-01T11:00:00Z"));

    expect(await db.syncRuns.listBySource(source.id)).toMatchObject([
      { outcome: "running" },
      { outcome: "failed", error: expect.stringMatching(/^interrupted: /) as unknown },
    ]);
  });

  test("tell when a source ran last and how often it failed since", async () => {
    const [fresh, failing, paused] = [
      await createSource(),
      await createSource(),
      await createSource(),
    ];
    await db.sources.update(paused.id, { enabled: false });
    const at = (hour: number) => new Date(Date.UTC(2027, 0, 1, hour));
    const run = async (hour: number, result: Parameters<typeof db.syncRuns.finish>[1]) => {
      const { id } = await db.syncRuns.start(failing.id, at(hour));
      await db.syncRuns.finish(id, result, at(hour));
    };
    const failure = { outcome: "failed", error: "timeout: x" } as const;
    const scheduleOf = async (id: string) =>
      (await db.sources.listSchedules()).find((schedule) => schedule.id === id);

    await run(1, failure);
    expect(await scheduleOf(failing.id)).toMatchObject({ lastStartedAt: at(1), failures: 1 });
    await run(2, { outcome: "unchanged" });
    expect(await scheduleOf(failing.id)).toMatchObject({ lastStartedAt: at(2), failures: 0 });
    await run(3, failure);
    await run(4, failure);
    expect(await scheduleOf(failing.id)).toEqual({
      id: failing.id,
      slug: failing.slug,
      intervalMinutes: 60,
      lastStartedAt: at(4),
      failures: 2,
      lastSuccessAt: at(2),
      held: false,
    });
    await run(5, { outcome: "held", received: 0, added: 0, changed: 0, removed: 9, skipped: 0 });
    expect(await scheduleOf(failing.id)).toMatchObject({ failures: 0, held: true });
    expect(await scheduleOf(fresh.id)).toMatchObject({
      lastStartedAt: null,
      lastSuccessAt: null,
      failures: 0,
      held: false,
    });
    expect(await scheduleOf(paused.id)).toBeUndefined();
  });

  test("disappear with their source", async () => {
    const source = await createSource();
    const run = await db.syncRuns.start(source.id, new Date());
    await db.sources.delete(source.id);

    expect(await db.syncRuns.finish(run.id, { outcome: "unchanged" }, new Date())).toBeNull();
    expect(await db.sources.lock(source.id)).toBe(false);
  });
});
