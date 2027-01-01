import type { AuditEntry, OrgUnit, Source, SyncRun } from "@calmeleon/db";

// Rows as the database returns them, for tests of components.

const timestamps = { createdAt: new Date(0), updatedAt: new Date(0) };

export const unitRow = (id: string, name: string, parentId: string | null = null): OrgUnit => ({
  id,
  name,
  parentId,
  slug: id,
  ...timestamps,
});

export const sourceRow = (changes: Partial<Source> = {}): Source => ({
  id: "source",
  slug: "city",
  name: "Stadtkalender",
  url: "https://example.org/secret.ics",
  ownerUnitId: "city",
  defaultUnitId: null,
  enabled: true,
  intervalMinutes: 60,
  priority: 0,
  timeZone: "Europe/Berlin",
  etag: null,
  lastModified: null,
  publishPermission: "Mail vom 1.1.",
  ...timestamps,
  ...changes,
});

export const runRow = (changes: Partial<SyncRun> = {}): SyncRun => ({
  id: "run",
  sourceId: "source",
  startedAt: new Date("2027-01-01T11:00:00Z"),
  finishedAt: new Date("2027-01-01T11:00:01Z"),
  outcome: "succeeded",
  received: 0,
  added: 0,
  changed: 0,
  removed: 0,
  skipped: 0,
  error: null,
  ...changes,
});

export const auditRow = (changes: Partial<AuditEntry> = {}): AuditEntry => ({
  id: "entry",
  actorId: "ada",
  action: "source.created",
  targetType: "Source",
  targetId: "source",
  details: null,
  createdAt: new Date("2027-01-01T11:00:00Z"),
  ...changes,
});
