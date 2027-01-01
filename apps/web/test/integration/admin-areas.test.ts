import { randomUUID } from "node:crypto";

import { AccessDeniedError, type Access, createAccess } from "@calmeleon/core";
import {
  type Database,
  type JobQueue,
  JobQueueUnavailableError,
  openDatabase,
  OrgUnitCycleError,
} from "@calmeleon/db";
import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

import { listChanges } from "../../src/server/changes.ts";
import {
  NameTakenError,
  NotFoundError,
  NotHeldError,
  SyncBusyError,
  UnitInRulesError,
  UnitInUseError,
} from "../../src/server/errors.ts";
import {
  acceptRemovals,
  createSource,
  deleteSource,
  getSource,
  getSourceDetails,
  listSources,
  mayOmitUnit,
  requestSync,
  setSourceEnabled,
  type SourceSettings,
  testSource,
  updateSource,
} from "../../src/server/sources.ts";
import {
  createUnit,
  deleteUnit,
  getUnitDetails,
  listEditableUnits,
  listUnitChoices,
  mayCreateOrganisation,
  moveUnit,
  renameUnit,
  updateUnit,
} from "../../src/server/units.ts";

// The service functions against a real database. Only the way to the worker is replaced; it has
// its own tests in packages/db and apps/worker.
const now = new Date("2027-02-01T12:00:00Z");

let server: TestDatabase;
let db: Database;
let admin: Access;

const queue = {
  requestSync: vi.fn<JobQueue["requestSync"]>(),
  requestPublish: vi.fn<JobQueue["requestPublish"]>(),
  requestSuggestions: vi.fn<JobQueue["requestSuggestions"]>(),
  testFeed: vi.fn<JobQueue["testFeed"]>(),
  lookUpAddress: vi.fn<JobQueue["lookUpAddress"]>(),
  close: vi.fn<JobQueue["close"]>(),
} satisfies JobQueue;

beforeAll(async () => {
  server = await startTestDatabase();
  db = openDatabase({ url: server.url });
  const userId = await server.addUser({ name: "Ada", role: "admin" });
  admin = createAccess({ userId, isAdmin: true, unitIds: [] });
});
afterAll(async () => {
  await db?.close();
  await server?.stop();
});
beforeEach(() => {
  vi.resetAllMocks();
  queue.requestSync.mockResolvedValue(true);
});

const slug = () => `test-${randomUUID()}`;
const addUnit = (parentId: string | null = null) =>
  db.orgUnits.create({ slug: slug(), name: "Unit", parentId });

/** root > unit > child, and root > sibling. The editor was given "unit". */
async function createTree() {
  const root = await addUnit();
  const unit = await addUnit(root.id);
  const child = await addUnit(unit.id);
  const sibling = await addUnit(root.id);
  const userId = await server.addUser({ name: "Eve" });
  const editor = createAccess({ userId, isAdmin: false, unitIds: [unit.id, child.id] });
  return { root, unit, child, sibling, editor };
}

const settings = (
  ownerUnitId: string | null,
  changes: Partial<SourceSettings> = {},
): SourceSettings => ({
  name: "City feed",
  slug: slug(),
  url: "https://example.org/secret-token.ics",
  ownerUnitId,
  defaultUnitId: null,
  defaultPlaceId: null,
  intervalMinutes: 60,
  priority: 0,
  timeZone: "Europe/Berlin",
  publishPermission: null,
  ...changes,
});

const actionsOn = async (type: string, id: string) =>
  (await db.auditLog.listByTarget(type, id)).map(({ action }) => action);

describe("sources", () => {
  test("are seen and changed only with the right on their units", async () => {
    const { unit, child, sibling, editor } = await createTree();
    const own = await createSource(db, editor, settings(unit.id, { defaultUnitId: child.id }));
    const foreign = await createSource(db, admin, settings(sibling.id));
    const mixed = await createSource(db, admin, settings(unit.id, { defaultUnitId: sibling.id }));

    expect((await listSources(db, editor)).map(({ source }) => source.id)).toEqual([own.id]);
    expect((await listSources(db, admin)).map(({ source }) => source.id)).toEqual(
      expect.arrayContaining([own.id, foreign.id, mixed.id]),
    );
    expect(await getSource(db, editor, own.id)).toEqual(own);

    for (const { id } of [foreign, mixed]) {
      expect(await getSource(db, editor, id)).toBeNull();
      expect(await getSourceDetails(db, editor, id, now)).toBeNull();
      for (const attempt of [
        () => updateSource(db, editor, queue, id, settings(unit.id)),
        () => setSourceEnabled(db, editor, { sourceId: id, enabled: false }),
        () => requestSync(db, editor, queue, id),
        () => acceptRemovals(db, editor, queue, { sourceId: id, removals: 1 }),
        () => deleteSource(db, editor, queue, id),
      ]) {
        await expect(attempt()).rejects.toThrow(AccessDeniedError);
      }
    }
    expect(await db.sources.get(foreign.id)).toEqual(foreign);
    expect(queue.requestSync).not.toHaveBeenCalled();
  });

  test("cannot be given to or taken from a unit of others", async () => {
    const { unit, sibling, editor } = await createTree();
    const { id, ...own } = await createSource(db, editor, settings(unit.id));

    for (const change of [{ ownerUnitId: sibling.id }, { defaultUnitId: sibling.id }]) {
      await expect(createSource(db, editor, settings(unit.id, change))).rejects.toThrow(
        AccessDeniedError,
      );
      await expect(
        updateSource(db, editor, queue, id, { ...settings(unit.id), ...change }),
      ).rejects.toThrow(AccessDeniedError);
      await expect(testSource(editor, queue, { ...settings(unit.id), ...change })).rejects.toThrow(
        AccessDeniedError,
      );
    }
    expect(await db.sources.get(id)).toMatchObject(own);
    expect(queue.testFeed).not.toHaveBeenCalled();
  });

  test("without a unit are for admins only", async () => {
    const { unit, editor } = await createTree();
    const nobodys = await createSource(db, admin, settings(null));
    const own = await createSource(db, editor, settings(unit.id));

    expect(nobodys.ownerUnitId).toBeNull();
    expect((await listSources(db, admin)).map(({ source }) => source.id)).toContain(nobodys.id);
    expect((await listSources(db, editor)).map(({ source }) => source.id)).toEqual([own.id]);
    expect([mayOmitUnit(admin), mayOmitUnit(editor)]).toEqual([true, false]);
    for (const attempt of [
      () => createSource(db, editor, settings(null, { defaultUnitId: unit.id })),
      () => updateSource(db, editor, queue, nobodys.id, { ownerUnitId: unit.id }),
      () => updateSource(db, editor, queue, own.id, { ownerUnitId: null }),
      () => deleteSource(db, editor, queue, nobodys.id),
      () => testSource(editor, queue, settings(null)),
    ]) {
      await expect(attempt()).rejects.toThrow(AccessDeniedError);
    }

    // An admin can hand it over and take it back.
    await updateSource(db, admin, queue, nobodys.id, { ownerUnitId: unit.id });
    expect(await getSource(db, editor, nobodys.id)).not.toBeNull();
    await updateSource(db, admin, queue, nobodys.id, { ownerUnitId: null });
    expect(await getSource(db, editor, nobodys.id)).toBeNull();
    const log = await db.auditLog.listByTarget("Source", nobodys.id);
    expect(log.at(-1)?.details).toEqual({ ownerUnitId: null });
  });

  test("log what changed, without the link", async () => {
    const unit = await addUnit();
    const before = settings(unit.id);
    const { id } = await createSource(db, admin, before);
    const after = {
      ...before,
      url: "https://example.org/other-token.ics",
      publishPermission: "Yes",
    };
    await updateSource(db, admin, queue, id, after);
    await updateSource(db, admin, queue, id, after);
    await setSourceEnabled(db, admin, { sourceId: id, enabled: false });
    await setSourceEnabled(db, admin, { sourceId: id, enabled: true });

    const log = await db.auditLog.listByTarget("Source", id);
    expect(log.map(({ action }) => action)).toEqual([
      "source.created",
      "source.updated",
      "source.paused",
      "source.resumed",
    ]);
    expect(log[1]?.details).toEqual({ url: "https://example.org/…", publishPermission: "Yes" });
    expect(JSON.stringify(log)).not.toContain("token");
    expect(await db.sources.get(id)).toMatchObject({ ...after, enabled: true });
  });

  test("tell the worker what it has to do again", async () => {
    const unit = await addUnit();
    const before = settings(unit.id);
    const { id } = await createSource(db, admin, before);

    await updateSource(db, admin, queue, id, { ...before, name: "New" });
    expect(queue.requestSync).not.toHaveBeenCalled();
    expect(queue.requestPublish).not.toHaveBeenCalled();

    await updateSource(db, admin, queue, id, { ...before, priority: 5 });
    expect(queue.requestSync).not.toHaveBeenCalled();
    expect(queue.requestPublish).toHaveBeenCalledOnce();

    await updateSource(db, admin, queue, id, { ...before, url: "https://example.org/b.ics" });
    expect(queue.requestSync).toHaveBeenCalledExactlyOnceWith({ sourceId: id });
  });

  test("are saved even if the worker cannot be told", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const unit = await addUnit();
    const before = settings(unit.id);
    const { id } = await createSource(db, admin, before);

    queue.requestPublish.mockRejectedValue(new JobQueueUnavailableError("no worker"));
    await updateSource(db, admin, queue, id, { ...before, priority: 7 });
    expect(await db.sources.get(id)).toMatchObject({ priority: 7 });
    expect(console.error).toHaveBeenCalledOnce();

    queue.requestPublish.mockRejectedValue(new Error("a bug"));
    await expect(updateSource(db, admin, queue, id, { ...before, priority: 8 })).rejects.toThrow(
      "a bug",
    );
  });

  test("need a short name of their own and existing units", async () => {
    const unit = await addUnit();
    const first = await createSource(db, admin, settings(unit.id));
    const second = await createSource(db, admin, settings(unit.id));

    await expect(createSource(db, admin, settings(unit.id, { slug: first.slug }))).rejects.toThrow(
      NameTakenError,
    );
    await expect(
      updateSource(db, admin, queue, second.id, settings(unit.id, { slug: first.slug })),
    ).rejects.toThrow(NameTakenError);
    await expect(createSource(db, admin, settings(randomUUID()))).rejects.toThrow(NotFoundError);
    await expect(
      updateSource(db, admin, queue, first.id, settings(unit.id, { defaultUnitId: randomUUID() })),
    ).rejects.toThrow(NotFoundError);
    await expect(
      updateSource(db, admin, queue, first.id, { defaultPlaceId: randomUUID() }),
    ).rejects.toThrow(NotFoundError);
  });

  test("that do not exist are reported", async () => {
    const id = randomUUID();
    const unit = await addUnit();

    expect(await getSourceDetails(db, admin, id, now)).toBeNull();
    for (const attempt of [
      () => updateSource(db, admin, queue, id, settings(unit.id)),
      () => setSourceEnabled(db, admin, { sourceId: id, enabled: false }),
      () => requestSync(db, admin, queue, id),
      () => acceptRemovals(db, admin, queue, { sourceId: id, removals: 1 }),
      () => deleteSource(db, admin, queue, id),
    ]) {
      await expect(attempt()).rejects.toThrow(NotFoundError);
    }
  });

  test("are synchronised on demand, once at a time", async () => {
    const { unit, editor } = await createTree();
    const { id } = await createSource(db, editor, settings(unit.id));

    await requestSync(db, editor, queue, id);
    expect(queue.requestSync).toHaveBeenCalledExactlyOnceWith({ sourceId: id });
    queue.requestSync.mockResolvedValue(false);
    await expect(requestSync(db, editor, queue, id)).rejects.toThrow(SyncBusyError);
  });

  test("let editors agree to what the held run reported, and no more", async () => {
    const { unit, editor } = await createTree();
    const { id: sourceId } = await createSource(db, editor, settings(unit.id));
    await expect(acceptRemovals(db, editor, queue, { sourceId, removals: 4 })).rejects.toThrow(
      NotHeldError,
    );

    const counts = { received: 1, added: 0, changed: 0, removed: 4, skipped: 0 };
    const run = await db.syncRuns.start(sourceId, now);
    await db.syncRuns.finish(run.id, { outcome: "held", ...counts }, now);

    queue.requestSync.mockResolvedValue(false);
    await expect(acceptRemovals(db, editor, queue, { sourceId, removals: 4 })).rejects.toThrow(
      SyncBusyError,
    );
    expect(await actionsOn("Source", sourceId)).toEqual(["source.created"]);

    queue.requestSync.mockResolvedValue(true);
    await acceptRemovals(db, editor, queue, { sourceId, removals: 3 });
    await acceptRemovals(db, editor, queue, { sourceId, removals: 1000 });
    expect(queue.requestSync.mock.calls.slice(1)).toEqual([
      [{ sourceId, acceptedRemovals: 3 }],
      [{ sourceId, acceptedRemovals: 4 }],
    ]);
    expect(await actionsOn("Source", sourceId)).toContain("source.removals-accepted");
  });

  test("show their runs, events and changes", async () => {
    const { unit, editor } = await createTree();
    const { id } = await createSource(db, editor, settings(unit.id));
    const older = await db.syncRuns.start(id, new Date("2027-01-01T10:00:00Z"));
    await db.syncRuns.finish(older.id, { outcome: "unchanged" }, now);
    const newer = await db.syncRuns.start(id, now);
    await setSourceEnabled(db, admin, { sourceId: id, enabled: false });

    const details = await getSourceDetails(db, editor, id, now);
    expect(details?.runs.map((run) => run.id)).toEqual([newer.id, older.id]);
    expect(details).toMatchObject({ eventCount: 0, events: [] });
    expect(details?.changes.map(({ actor, entry }) => [actor, entry.action])).toEqual([
      ["Ada", "source.paused"],
      ["Eve", "source.created"],
    ]);
    const listed = (await listSources(db, editor)).find(({ source }) => source.id === id);
    expect(listed?.lastRun?.id).toBe(newer.id);
  });

  test("are deleted with everything they brought", async () => {
    const { unit, editor } = await createTree();
    const { id } = await createSource(db, editor, settings(unit.id));
    await db.syncRuns.start(id, now);

    await deleteSource(db, editor, queue, id);

    expect(await db.sources.get(id)).toBeNull();
    expect(await db.syncRuns.listBySource(id)).toEqual([]);
    expect(await actionsOn("Source", id)).toEqual(["source.created", "source.deleted"]);
    expect(queue.requestPublish).toHaveBeenCalledOnce();
  });

  test("are tested through the worker", async () => {
    const { unit, editor } = await createTree();
    const answer = { ok: false, error: "timeout: x" } as const;
    queue.testFeed.mockResolvedValue(answer);
    const { url, timeZone, ...rest } = settings(unit.id);

    expect(await testSource(editor, queue, { url, timeZone, ...rest })).toEqual(answer);
    expect(queue.testFeed).toHaveBeenCalledExactlyOnceWith({ url, timeZone });
  });
});

describe("units", () => {
  const input = (parentId: string | null) => ({ name: "New", slug: slug(), parentId });

  test("are seen only with the right on them", async () => {
    const { root, unit, child, sibling, editor } = await createTree();

    const ids = (await listEditableUnits(db, editor)).map(({ id }) => id);
    expect(ids.toSorted()).toEqual([unit.id, child.id].toSorted());
    expect(await listUnitChoices(db, editor)).toEqual([
      [unit.id, "Unit › Unit"],
      [child.id, "Unit › Unit › Unit"],
    ]);
    expect(await getUnitDetails(db, editor, root.id)).toBeNull();
    expect(await getUnitDetails(db, editor, sibling.id)).toBeNull();
    expect(await getUnitDetails(db, admin, randomUUID())).toBeNull();
    expect([mayCreateOrganisation(admin), mayCreateOrganisation(editor)]).toEqual([true, false]);
  });

  test("offer exactly what the user may do", async () => {
    const { root, unit, child, sibling, editor } = await createTree();
    const second = await addUnit(child.id);
    const withSecond = createAccess({ ...editor, unitIds: [...editor.unitIds, second.id] });
    const rightsOn = async (access: Access, id: string) =>
      (await getUnitDetails(db, access, id))?.rights;

    expect(await rightsOn(withSecond, unit.id)).toEqual({
      extend: true,
      delete: false,
      moveTo: [],
    });
    expect(await rightsOn(withSecond, second.id)).toEqual({
      extend: true,
      delete: true,
      moveTo: [unit.id],
    });
    const byAdmin = await rightsOn(admin, unit.id);
    expect(byAdmin).toMatchObject({ extend: true, delete: true });
    expect(byAdmin?.moveTo).toEqual(expect.arrayContaining([null, sibling.id]));
    for (const id of [root.id, unit.id, child.id, second.id]) {
      expect(byAdmin?.moveTo).not.toContain(id);
    }
  });

  test("are changed only with the right on them, or on the parent", async () => {
    const { root, unit, child, sibling, editor } = await createTree();
    const names = { name: "Renamed", slug: slug() };

    for (const attempt of [
      () => createUnit(db, editor, input(null)),
      () => createUnit(db, editor, input(root.id)),
      () => renameUnit(db, editor, queue, { unitId: sibling.id, ...names }),
      () => updateUnit(db, editor, queue, root.id, { address: "Markt 1" }),
      () => moveUnit(db, editor, queue, { unitId: unit.id, parentId: null }),
      () => moveUnit(db, editor, queue, { unitId: child.id, parentId: sibling.id }),
      () => moveUnit(db, editor, queue, { unitId: child.id, parentId: null }),
      () => deleteUnit(db, editor, queue, unit.id),
      () => deleteUnit(db, editor, queue, sibling.id),
    ]) {
      await expect(attempt()).rejects.toThrow(AccessDeniedError);
    }

    const added = await createUnit(db, editor, input(unit.id));
    const withAdded = createAccess({ ...editor, unitIds: [...editor.unitIds, added.id] });
    await renameUnit(db, editor, queue, { unitId: unit.id, ...names });
    await updateUnit(db, editor, queue, unit.id, { address: "Markt 1" });
    await moveUnit(db, withAdded, queue, { unitId: added.id, parentId: child.id });
    expect(await db.orgUnits.get(unit.id)).toMatchObject({ ...names, address: "Markt 1" });
    expect(await db.orgUnits.get(added.id)).toMatchObject({ parentId: child.id });
    await deleteUnit(db, withAdded, queue, added.id);
    expect(await db.orgUnits.get(added.id)).toBeNull();
  });

  test("are logged once per change, and published anew", async () => {
    const [root, other] = [await addUnit(), await addUnit()];
    const { id, name, slug: oldSlug } = await createUnit(db, admin, input(root.id));
    expect(queue.requestPublish).not.toHaveBeenCalled();

    await renameUnit(db, admin, queue, { unitId: id, name, slug: oldSlug });
    await renameUnit(db, admin, queue, { unitId: id, name: "Other", slug: oldSlug });
    for (let time = 0; time < 2; time++) {
      await moveUnit(db, admin, queue, { unitId: id, parentId: other.id });
    }
    const details = await getUnitDetails(db, admin, id);
    expect(details?.changes.map(({ entry }) => entry.action)).toEqual([
      "unit.moved",
      "unit.renamed",
      "unit.created",
    ]);
    await moveUnit(db, admin, queue, { unitId: id, parentId: null });
    await deleteUnit(db, admin, queue, id);
    expect(await actionsOn("OrgUnit", id)).toHaveLength(5);
    expect(queue.requestPublish).toHaveBeenCalled();
  });

  test("keep the tree and its names intact", async () => {
    const { root, unit, child, sibling } = await createTree();
    const missing = randomUUID();

    await expect(
      moveUnit(db, admin, queue, { unitId: unit.id, parentId: child.id }),
    ).rejects.toThrow(OrgUnitCycleError);
    await expect(
      moveUnit(db, admin, queue, { unitId: unit.id, parentId: unit.id }),
    ).rejects.toThrow(OrgUnitCycleError);
    await expect(createUnit(db, admin, { ...input(root.id), slug: sibling.slug })).rejects.toThrow(
      NameTakenError,
    );
    await expect(
      renameUnit(db, admin, queue, { unitId: unit.id, name: "Unit", slug: sibling.slug }),
    ).rejects.toThrow(NameTakenError);
    await expect(deleteUnit(db, admin, queue, unit.id)).rejects.toThrow(UnitInUseError);
    await createSource(db, admin, settings(sibling.id));
    await expect(deleteUnit(db, admin, queue, sibling.id)).rejects.toThrow(UnitInUseError);

    for (const attempt of [
      () => createUnit(db, admin, input(missing)),
      () => moveUnit(db, admin, queue, { unitId: unit.id, parentId: missing }),
      () => renameUnit(db, admin, queue, { unitId: missing, name: "Unit", slug: slug() }),
      () => deleteUnit(db, admin, queue, missing),
    ]) {
      await expect(attempt()).rejects.toThrow(NotFoundError);
    }
  });

  test("named by the active rules keep their path", async () => {
    const { root, unit, child, sibling } = await createTree();
    const path = [root.slug, unit.slug, child.slug].join("/");
    const { id } = await db.ruleSets.createDraft({
      version: 1,
      organiser: [{ name: "Choir", when: { title: { contains: "Choir" } }, unit: path }],
    });
    await db.ruleSets.activate(id, now);

    for (const attempt of [
      () => renameUnit(db, admin, queue, { unitId: root.id, name: "Unit", slug: slug() }),
      () => moveUnit(db, admin, queue, { unitId: unit.id, parentId: sibling.id }),
      () => deleteUnit(db, admin, queue, child.id),
    ]) {
      await expect(attempt()).rejects.toThrow(UnitInRulesError);
    }
    expect(await db.orgUnits.get(child.id)).not.toBeNull();

    // What the rules do not name can change.
    await renameUnit(db, admin, queue, { unitId: root.id, name: "New name", slug: root.slug });
    await deleteUnit(db, admin, queue, sibling.id);
  });
});

describe("the list of all changes", () => {
  test("names people and objects, also deleted ones", async () => {
    const unit = await addUnit();
    const kept = await createSource(db, admin, settings(unit.id, { name: "Kept" }));
    const gone = await createSource(db, admin, settings(unit.id, { name: "Gone" }));
    await deleteSource(db, admin, queue, gone.id);
    await db.auditLog.record({
      actorId: null,
      action: "other",
      targetType: "Other",
      targetId: "1",
    });

    const changes = await listChanges(db, admin);
    const about = (id: string) =>
      changes
        .filter(({ entry }) => entry.targetId === id)
        .map(({ actor, target, entry }) => [actor, target, entry.action]);
    expect(about(kept.id)).toEqual([["Ada", "Kept", "source.created"]]);
    expect(about(gone.id)).toEqual([
      ["Ada", "Gone", "source.deleted"],
      ["Ada", "Gone", "source.created"],
    ]);
    expect(about("1")).toEqual([[null, null, "other"]]);
  });

  test("is for admins only", async () => {
    const { editor } = await createTree();
    await expect(listChanges(db, editor)).rejects.toThrow(AccessDeniedError);
  });
});
