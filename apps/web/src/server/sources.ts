import { type Access, authorize, isAllowed, type ProtectedObject } from "@calmeleon/core";
import {
  type Database,
  type FeedTestResult,
  isTaken,
  type JobQueue,
  maskFeedUrl,
  type Repositories,
  type Source,
  type StoredSourceEvent,
  type SyncRun,
} from "@calmeleon/db";

import { type Change, changesOf } from "./changes.ts";
import { ifPossible } from "./if-possible.ts";
import { NameTakenError, NotFoundError, NotHeldError, SyncBusyError } from "./errors.ts";

/** What editors decide about a source. */
export type SourceSettings = Pick<
  Source,
  | "name"
  | "slug"
  | "url"
  | "ownerUnitId"
  | "defaultUnitId"
  | "defaultPlaceId"
  | "intervalMinutes"
  | "priority"
  | "timeZone"
  | "publishPermission"
>;

type Units = Pick<Source, "ownerUnitId" | "defaultUnitId">;

const protectedSource = ({ ownerUnitId, defaultUnitId }: Units): ProtectedObject => ({
  type: "Source",
  ownerUnitId,
  defaultUnitId,
});

export interface SourceWithRun {
  source: Source;
  lastRun: SyncRun | null;
}

/** Whether the user may have sources that belong to no unit. Only admins may. */
export const mayOmitUnit = (access: Access): boolean =>
  isAllowed(access, "create", protectedSource({ ownerUnitId: null, defaultUnitId: null }));

/** The sources that the user may edit, by name. */
export async function listSources(database: Database, access: Access): Promise<SourceWithRun[]> {
  const [sources, runs] = await Promise.all([
    database.sources.list(),
    database.syncRuns.listLatest(),
  ]);
  const bySource = new Map(runs.map((run) => [run.sourceId, run]));
  return sources
    .filter((source) => isAllowed(access, "read", protectedSource(source)))
    .map((source) => ({ source, lastRun: bySource.get(source.id) ?? null }));
}

/** A source, or `null` if it does not exist or belongs to others. */
export async function getSource(
  database: Database,
  access: Access,
  id: string,
): Promise<Source | null> {
  const source = await database.sources.get(id);
  return source && isAllowed(access, "read", protectedSource(source)) ? source : null;
}

export interface SourceDetails {
  source: Source;
  /** Newest first. */
  runs: SyncRun[];
  /** How many events the source contains, of which `events` are some. */
  eventCount: number;
  events: StoredSourceEvent[];
  changes: Change[];
}

export async function getSourceDetails(
  database: Database,
  access: Access,
  id: string,
  now: Date,
): Promise<SourceDetails | null> {
  const source = await getSource(database, access, id);
  if (!source) return null;
  const [runs, eventCount, events, changes] = await Promise.all([
    database.syncRuns.listBySource(id, 20),
    database.sourceEvents.countPresentBySource(id),
    database.sourceEvents.listPresentBySource(id, { from: now, limit: 20 }),
    changesOf(database, "Source", source),
  ]);
  return { source, runs, eventCount, events, changes };
}

/** The latest runs of a source, newest first, or `null` as with `getSource`. */
export async function listSourceRuns(
  database: Database,
  access: Access,
  id: string,
  limit: number,
): Promise<SyncRun[] | null> {
  const source = await getSource(database, access, id);
  return source && database.syncRuns.listBySource(id, limit);
}

/** Adds a source. The worker fetches it for the first time within a minute. */
export async function createSource(
  database: Database,
  access: Access,
  settings: SourceSettings,
): Promise<Source> {
  authorize(access, "create", protectedSource(settings));
  return refuseTakenName(() =>
    database.transaction(async ({ orgUnits, places, sources, auditLog }) => {
      await requireUnits(orgUnits, settings);
      await requirePlace(places, settings);
      const source = await sources.create(settings);
      await auditLog.record({
        actorId: access.userId,
        action: "source.created",
        targetType: "Source",
        targetId: source.id,
        details: forLog(settings),
      });
      return source;
    }),
  );
}

/** Changes the settings that are given. A new link or time zone is fetched at once. */
export async function updateSource(
  database: Database,
  access: Access,
  queue: JobQueue,
  id: string,
  settings: Changes,
): Promise<void> {
  const changes = await change(database, access, id, settings);
  const changed = (...fields: (keyof SourceSettings)[]) =>
    fields.some((field) => changes[field] !== undefined);
  if (changed("url", "timeZone")) await ifPossible(queue.requestSync({ sourceId: id }));
  if (
    changed("slug", "priority", "timeZone", "defaultUnitId", "defaultPlaceId", "publishPermission")
  ) {
    await ifPossible(queue.requestPublish());
  }
}

/** Pauses a source, or lets it go on. Its events stay. */
export async function setSourceEnabled(
  database: Database,
  access: Access,
  { sourceId, enabled }: { sourceId: string; enabled: boolean },
): Promise<void> {
  await change(database, access, sourceId, { enabled });
}

/** Deletes a source with its events and its run history. */
export async function deleteSource(
  database: Database,
  access: Access,
  queue: JobQueue,
  id: string,
): Promise<void> {
  await database.transaction(async ({ sources, auditLog }) => {
    const source = await lockSource(sources, id);
    authorize(access, "delete", protectedSource(source));
    await sources.delete(id);
    await auditLog.record({
      actorId: access.userId,
      action: "source.deleted",
      targetType: "Source",
      targetId: id,
      details: { name: source.name, slug: source.slug },
    });
  });
  await ifPossible(queue.requestPublish());
}

/** Fetches a source now, also a paused one. */
export async function requestSync(
  database: Database,
  access: Access,
  queue: JobQueue,
  sourceId: string,
): Promise<void> {
  const source = await database.sources.get(sourceId);
  if (!source) throw new NotFoundError("The source does not exist");
  authorize(access, "update", protectedSource(source));
  if (!(await queue.requestSync({ sourceId }))) throw new SyncBusyError("A sync is under way");
}

/**
 * Agrees that events vanish, after a run was held because of them. `removals` is the number that
 * the editor saw; if more are missing by now, the new run is held again.
 */
export async function acceptRemovals(
  database: Database,
  access: Access,
  queue: JobQueue,
  { sourceId, removals }: { sourceId: string; removals: number },
): Promise<void> {
  const source = await database.sources.get(sourceId);
  if (!source) throw new NotFoundError("The source does not exist");
  authorize(access, "update", protectedSource(source));
  const [lastRun] = await database.syncRuns.listBySource(sourceId, 1);
  if (lastRun?.outcome !== "held") throw new NotHeldError("The latest run is not held");

  const acceptedRemovals = Math.min(removals, lastRun.removed);
  // Within the transaction, so that the log has the entry exactly if the job was queued.
  await database.transaction(async ({ auditLog }) => {
    await auditLog.record({
      actorId: access.userId,
      action: "source.removals-accepted",
      targetType: "Source",
      targetId: sourceId,
      details: { removals: String(acceptedRemovals) },
    });
    if (!(await queue.requestSync({ sourceId, acceptedRemovals }))) {
      throw new SyncBusyError("A sync is under way");
    }
  });
}

/** Tries out a link for a source of these units, without storing anything. */
export async function testSource(
  access: Access,
  queue: JobQueue,
  { url, timeZone, ...units }: Pick<Source, "url" | "timeZone"> & Units,
): Promise<FeedTestResult> {
  authorize(access, "create", protectedSource(units));
  return queue.testFeed({ url, timeZone });
}

type Changes = Partial<SourceSettings & Pick<Source, "enabled">>;

/** Saves what differs, and returns it. */
function change(database: Database, access: Access, id: string, wanted: Changes): Promise<Changes> {
  return refuseTakenName(() =>
    database.transaction(async ({ orgUnits, places, sources, auditLog }) => {
      const source = await lockSource(sources, id);
      authorize(
        access,
        "update",
        protectedSource(source),
        protectedSource({ ...source, ...wanted }),
      );
      const changes: Changes = Object.fromEntries(
        Object.entries(wanted).filter(([field, value]) => source[field as keyof Source] !== value),
      );
      if (Object.keys(changes).length === 0) return changes;
      await requireUnits(orgUnits, { ...source, ...changes });
      await requirePlace(places, { ...source, ...changes });
      await sources.update(id, changes);
      const { enabled, ...settings } = changes;
      const record = (action: string, details: Record<string, string | null>) =>
        auditLog.record({
          actorId: access.userId,
          action,
          targetType: "Source",
          targetId: id,
          details,
        });
      if (Object.keys(settings).length > 0) await record("source.updated", forLog(settings));
      if (enabled !== undefined) await record(enabled ? "source.resumed" : "source.paused", {});
      return changes;
    }),
  );
}

async function lockSource(sources: Repositories["sources"], id: string): Promise<Source> {
  const source = (await sources.lock(id)) && (await sources.get(id));
  if (!source) throw new NotFoundError("The source does not exist");
  return source;
}

async function requireUnits(
  orgUnits: Repositories["orgUnits"],
  { ownerUnitId, defaultUnitId }: Units,
): Promise<void> {
  for (const id of [ownerUnitId, defaultUnitId]) {
    if (id !== null && !(await orgUnits.get(id))) throw new NotFoundError("A unit does not exist");
  }
}

async function requirePlace(
  places: Repositories["places"],
  { defaultPlaceId }: Pick<Source, "defaultPlaceId">,
): Promise<void> {
  if (defaultPlaceId !== null && !(await places.get(defaultPlaceId))) {
    throw new NotFoundError("The place does not exist");
  }
}

async function refuseTakenName<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (isTaken(error)) throw new NameTakenError("Another source has this short name");
    throw error;
  }
}

/** The settings as texts. The link can contain a private token, so only its server is kept. */
function forLog(settings: Partial<SourceSettings>): Record<string, string | null> {
  return Object.fromEntries(
    Object.entries(settings).map(([field, value]) => [
      field,
      field === "url" ? maskFeedUrl(String(value)) : value === null ? null : String(value),
    ]),
  );
}
