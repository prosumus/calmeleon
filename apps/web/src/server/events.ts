import {
  type Access,
  authorize,
  type CorrectableValues,
  type Correction,
  type CorrectionField,
  type CorrectionValues,
  correctionField,
  hasSourceChanged,
  isAllowed,
  isSameValue,
} from "@calmeleon/core";
import type {
  Database,
  EventSelection,
  FoundEvent,
  OrgUnit,
  Place,
  PublishedEvent,
  Repositories,
} from "@calmeleon/db";
import { publishWithin, toValues } from "@calmeleon/pipeline";

import { type Change, changesOf } from "./changes.ts";
import { NotFoundError } from "./errors.ts";

/** A field in which an event differs, or should differ, from its sources. */
export interface CorrectedField {
  field: CorrectionField;
  /** What the sources say now. */
  source: unknown;
  /**
   * The editor's own correction. `null` if the field follows a correction of the series the event
   * belongs to.
   */
  own: {
    value: unknown;
    /** What the sources said when it was made or last confirmed. */
    previousSource: unknown;
    /** The sources say something new since then. */
    isSourceChanged: boolean;
    /** Why it changes nothing at the moment: the sources say the same, or it cannot be used. */
    idle: "same" | "unusable" | null;
    editor: string | null;
    updatedAt: Date;
  } | null;
}

export interface EventDetails {
  event: PublishedEvent;
  values: CorrectableValues;
  corrected: CorrectedField[];
  /** Names of its sources. */
  sources: string[];
  /** The series of a changed occurrence. */
  series: PublishedEvent | null;
  /** The changed occurrences of a series. */
  occurrences: PublishedEvent[];
  units: OrgUnit[];
  places: Place[];
  /** IDs of the units the user may move it to. `null` stands for none. */
  moveTo: (string | null)[];
  changes: Change[];
}

/** The published events that the user may edit. `page` counts from 1. */
export async function listEvents(
  database: Database,
  access: Access,
  { text, selection, page }: { text: string; selection: EventSelection; page: number },
  now: Date,
  pageSize: number,
): Promise<{ items: FoundEvent[]; count: number }> {
  const { items, count } = await database.events.search({
    unitIds: access.isAdmin ? null : access.unitIds,
    text,
    selection,
    now,
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  for (const { event } of items) authorize(access, "read", toProtected(event));
  return { items, count };
}

/** `null` if the event does not exist, is withdrawn, or belongs to others. */
export async function getEventDetails(
  database: Database,
  access: Access,
  eventId: string,
): Promise<EventDetails | null> {
  const event = await database.events.get(eventId);
  if (!event || event.withdrawnAt || !isAllowed(access, "read", toProtected(event))) return null;
  const [corrected, sourceIds, sources, series, occurrences, units, places, changes] =
    await Promise.all([
      correctedFields(database, event),
      database.sourceEvents.listSourceIds(eventId),
      database.sources.list(),
      event.seriesId === null ? null : database.events.get(event.seriesId),
      database.events.listChanges(eventId),
      database.orgUnits.list(),
      database.places.list(),
      changesOf(database, "Event", { id: eventId, name: event.title }),
    ]);
  const isOpen = (other: PublishedEvent) => isAllowed(access, "read", toProtected(other));
  return {
    event,
    values: toValues(event),
    corrected,
    sources: sources.filter(({ id }) => sourceIds.includes(id)).map(({ name }) => name),
    series: series && isOpen(series) ? series : null,
    occurrences: occurrences.filter(isOpen),
    units,
    places,
    moveTo: [null, ...units.map(({ id }) => id)].filter((unitId) =>
      isAllowed(access, "update", toProtected({ unitId })),
    ),
    changes,
  };
}

/**
 * Replaces some fields of an event from now on, also after the next sync. A value that the sources
 * have anyway takes an earlier correction back.
 */
export async function correctEvent(
  database: Database,
  access: Access,
  { eventId, values }: { eventId: string; values: CorrectionValues },
  now: Date,
): Promise<void> {
  await change(database, access, eventId, now, (repositories, event) =>
    correct(repositories, access, event, values),
  );
}

/** As `correctEvent`, for a change that also writes something else. */
export async function correctWithin(
  repositories: Repositories,
  access: Access,
  eventId: string,
  now: Date,
  valuesFor: (event: PublishedEvent) => CorrectionValues,
): Promise<void> {
  await changeWithin(repositories, access, eventId, now, (event) =>
    correct(repositories, access, event, valuesFor(event)),
  );
}

async function correct(
  repositories: Repositories,
  access: Access,
  event: PublishedEvent,
  values: CorrectionValues,
): Promise<void> {
  const eventId = event.id;
  const { eventCorrections, orgUnits, places, auditLog } = repositories;
  const shown = toValues(event);
  const source = sourceValuesOf(event);
  const own = new Map(
    (await eventCorrections.listByEvent(eventId)).map(({ field, value }) => [field, value]),
  );
  const corrections = Object.entries(values)
    .filter(([, value]) => value !== undefined)
    .map(([field, value]) => ({ field, value }) as Correction)
    .filter(({ field, value }) =>
      own.has(field) ? !isSameValue(value, own.get(field)) : !isSameValue(value, shown[field]),
    );
  if (corrections.length === 0) return;

  for (const correction of corrections) {
    const { field, value } = correction;
    if (field === "unitId") {
      authorize(access, "update", toProtected({ unitId: value }));
      if (value !== null && !(await orgUnits.get(value))) {
        throw new NotFoundError("The unit does not exist");
      }
    }
    if (field === "placeId" && value !== null && !(await places.get(value))) {
      throw new NotFoundError("The place does not exist");
    }
    const sourceValue = source[field];
    // A changed occurrence would follow the correction of its series again.
    if (isSameValue(value, sourceValue) && event.seriesId === null) {
      await eventCorrections.remove(eventId, field);
    } else {
      await eventCorrections.set({
        ...correction,
        eventId,
        sourceValue,
        editedById: access.userId,
      });
    }
  }
  await auditLog.record({
    ...entry(access, "event.corrected", eventId),
    details: Object.fromEntries(
      corrections.map(({ field, value }) => [field, JSON.stringify(value)]),
    ),
  });
}

/** Takes a correction back, so that the value of the sources counts again. */
export async function undoCorrection(
  database: Database,
  access: Access,
  { eventId, field }: { eventId: string; field: CorrectionField },
  now: Date,
): Promise<void> {
  await change(database, access, eventId, now, async ({ eventCorrections, auditLog }) => {
    const correction = (await eventCorrections.listByEvent(eventId)).find(
      (correction) => correction.field === field,
    );
    if (!correction) throw new NotFoundError("The correction does not exist");
    await eventCorrections.remove(eventId, field);
    await auditLog.record({
      ...entry(access, "event.correction-undone", eventId),
      details: { [field]: JSON.stringify(correction.value) },
    });
  });
}

/** Keeps a correction although the sources have changed, which ends the hint about it. */
export async function confirmCorrection(
  database: Database,
  access: Access,
  { eventId, field }: { eventId: string; field: CorrectionField },
  now: Date,
): Promise<void> {
  await change(database, access, eventId, now, async ({ eventCorrections, auditLog }, event) => {
    const correction = (await eventCorrections.listByEvent(eventId)).find(
      (correction) => correction.field === field,
    );
    if (!correction) throw new NotFoundError("The correction does not exist");
    await eventCorrections.set({
      ...correction,
      sourceValue: sourceValuesOf(event)[field],
      editedById: access.userId,
    });
    await auditLog.record({
      ...entry(access, "event.correction-confirmed", eventId),
      details: { [field]: JSON.stringify(correction.value) },
    });
  });
}

/**
 * Runs a change to the corrections of an event and builds the published events with it. The user
 * needs the right on the unit the event has before and on the one it has afterwards, which can
 * also come from the sources. Otherwise nothing is saved.
 */
async function change(
  database: Database,
  access: Access,
  eventId: string,
  now: Date,
  work: (repositories: Repositories, event: PublishedEvent) => Promise<void>,
): Promise<void> {
  await database.transaction((repositories) =>
    changeWithin(repositories, access, eventId, now, (event) => work(repositories, event)),
  );
}

async function changeWithin(
  repositories: Repositories,
  access: Access,
  eventId: string,
  now: Date,
  work: (event: PublishedEvent) => Promise<void>,
): Promise<void> {
  // Nobody else changes events or corrections until this is done.
  await repositories.events.lock();
  const event = await repositories.events.get(eventId);
  if (!event || event.withdrawnAt) throw new NotFoundError("The event is not published");
  authorize(access, "update", toProtected(event));
  await work(event);
  await publishWithin(repositories, now);
  const after = await repositories.events.get(eventId);
  if (after) authorize(access, "update", toProtected(after));
}

const toProtected = ({ unitId }: { unitId: string | null }) => ({ type: "Event" as const, unitId });

const entry = (access: Access, action: string, targetId: string) => ({
  actorId: access.userId,
  action,
  targetType: "Event",
  targetId,
});

/** Written by the pipeline, so the shape is known. */
const replacedValues = ({ sourceValues }: PublishedEvent) =>
  sourceValues as Partial<CorrectableValues> | null;

/** What the sources and rules say about an event, without any correction. */
const sourceValuesOf = (event: PublishedEvent): CorrectableValues => ({
  ...toValues(event),
  ...replacedValues(event),
});

async function correctedFields(
  { eventCorrections, users }: Database,
  event: PublishedEvent,
): Promise<CorrectedField[]> {
  const stored = new Map(
    (await eventCorrections.listByEvent(event.id)).map((correction) => [
      correction.field,
      correction,
    ]),
  );
  const editorIds = [
    ...new Set([...stored.values()].flatMap(({ editedById }) => editedById ?? [])),
  ];
  const editors = new Map(
    (await Promise.all(editorIds.map((id) => users.get(id)))).flatMap((user) =>
      user ? [[user.id, user.name]] : [],
    ),
  );
  const replaced = replacedValues(event);
  const source = sourceValuesOf(event);
  return correctionField.options.flatMap((field): CorrectedField[] => {
    const own = stored.get(field);
    const isInEffect = replaced !== null && field in replaced;
    if (!own) return isInEffect ? [{ field, source: source[field], own: null }] : [];
    return [
      {
        field,
        source: source[field],
        own: {
          value: own.value,
          previousSource: own.sourceValue,
          isSourceChanged: hasSourceChanged(own, replaced),
          idle: isInEffect ? null : isSameValue(own.value, source[field]) ? "same" : "unusable",
          editor: editors.get(own.editedById ?? "") ?? null,
          updatedAt: own.updatedAt,
        },
      },
    ];
  });
}
