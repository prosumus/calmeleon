import { NO_ADDRESS } from "@calmeleon/core";
import type { AuditEntry, OrgUnit, Place, PublishedEvent, Source, SyncRun } from "@calmeleon/db";

// Rows as the database returns them, for tests of components.

const timestamps = { createdAt: new Date(0), updatedAt: new Date(0) };

export const unitRow = (
  id: string,
  name: string,
  parentId: string | null = null,
  changes: Partial<OrgUnit> = {},
): OrgUnit => ({
  id,
  name,
  parentId,
  slug: id,
  ...NO_ADDRESS,
  coordinatesFromGoogle: false,
  googlePlaceId: null,
  email: null,
  phone: null,
  website: null,
  ...timestamps,
  ...changes,
});

export const placeRow = (
  id: string,
  name: string,
  kind: Place["kind"],
  parentId: string | null = null,
  changes: Partial<Place> = {},
): Place => ({
  id,
  name,
  kind,
  parentId,
  aliases: [],
  ...NO_ADDRESS,
  coordinatesFromGoogle: false,
  googlePlaceId: null,
  email: null,
  phone: null,
  website: null,
  ...timestamps,
  ...changes,
});

export const sourceRow = (changes: Partial<Source> = {}): Source => ({
  id: "source",
  slug: "city",
  name: "Stadtkalender",
  url: "https://example.org/secret.ics",
  ownerUnitId: "city",
  defaultUnitId: null,
  defaultPlaceId: null,
  enabled: true,
  intervalMinutes: 60,
  priority: 0,
  timeZone: "Europe/Berlin",
  etag: null,
  lastModified: null,
  readerVersion: 1,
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

export const eventRow = (changes: Partial<PublishedEvent> = {}): PublishedEvent => ({
  id: "event",
  title: "Konzert",
  description: null,
  location: null,
  url: null,
  organizerName: null,
  categories: [],
  startsAt: new Date("2027-05-31T22:00:00Z"),
  endsAt: new Date("2027-06-01T22:00:00Z"),
  allDay: true,
  startsOn: "2027-06-01",
  endsOn: "2027-06-02",
  timeZone: "Europe/Berlin",
  latitude: null,
  longitude: null,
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
  ...timestamps,
  ...changes,
});
