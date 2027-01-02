import { type Access, authorize } from "@calmeleon/core";
import type { AuditEntry, Database } from "@calmeleon/db";

import { treeLabels, unitLabels } from "../admin/unit-labels.ts";

/** An entry of the audit log, with names instead of IDs. */
export interface Change {
  entry: AuditEntry;
  /** `null` if the user was deleted, or calmeleon made the change itself. */
  actor: string | null;
  /** `null` if the object is gone and the log does not have its name. */
  target: string | null;
}

const LIMIT = 200;

/** The latest changes to anything, newest first. */
export async function listChanges(database: Database, access: Access): Promise<Change[]> {
  authorize(access, "read", { type: "AuditLog" });
  const [entries, users, units, places, sources, calendars] = await Promise.all([
    database.auditLog.listLatest(LIMIT),
    database.users.list(),
    database.orgUnits.list(),
    database.places.list(),
    database.sources.list(),
    database.publishedCalendars.list(),
  ]);
  const eventIds = entries.flatMap(({ targetType, targetId }) =>
    targetType === "Event" ? [targetId] : [],
  );
  const events = await database.events.listTitles([...new Set(eventIds)]);
  const people = new Map(users.map(({ id, name }) => [id, name]));
  const names = new Map([
    ...people,
    ...unitLabels(units),
    ...treeLabels(places),
    ...[...sources, ...calendars].map(({ id, name }): [string, string] => [id, name]),
    ...events.map(({ id, title }): [string, string] => [id, title]),
  ]);
  return entries.map((entry) => ({
    entry,
    actor: people.get(entry.actorId ?? "") ?? null,
    target: names.get(entry.targetId) ?? nameIn(entry),
  }));
}

/** What happened to one object, newest first. The caller checks the right to read it. */
export async function changesOf(
  database: Database,
  targetType:
    "Source" | "OrgUnit" | "Place" | "PublishedCalendar" | "Event" | "FeedPlace" | "FeedOrganizer",
  target: { id: string; name: string },
): Promise<Change[]> {
  const entries = await database.auditLog.listByTarget(targetType, target.id);
  const actors = new Set(entries.flatMap(({ actorId }) => actorId ?? []));
  const users = await Promise.all([...actors].map((id) => database.users.get(id)));
  const names = new Map(users.flatMap((user) => (user ? [[user.id, user.name]] : [])));
  return entries
    .map((entry) => ({
      entry,
      actor: names.get(entry.actorId ?? "") ?? null,
      target: target.name,
    }))
    .toReversed();
}

function nameIn({ details }: AuditEntry): string | null {
  const name = (details as Record<string, unknown> | null)?.["name"];
  return typeof name === "string" ? name : null;
}
