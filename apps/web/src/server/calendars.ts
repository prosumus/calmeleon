import { type Access, authorize, type EventFilter, isAllowed } from "@calmeleon/core";
import {
  type Database,
  isTaken,
  type PublicOccurrence,
  type PublishedCalendar,
  type Repositories,
} from "@calmeleon/db";

import { treeLabels, unitLabels } from "../admin/unit-labels.ts";
import { type Change, changesOf } from "./changes.ts";
import { NameTakenError, NotFoundError } from "./errors.ts";

/** What editors decide about a published calendar. */
export type CalendarSettings = Pick<PublishedCalendar, "name" | "ownerUnitId" | "filter">;

const protectedCalendar = ({ ownerUnitId }: Pick<PublishedCalendar, "ownerUnitId">) => ({
  type: "PublishedCalendar" as const,
  ownerUnitId,
});

/** The calendars that the user may edit, by name. */
export async function listEditableCalendars(
  database: Database,
  access: Access,
): Promise<PublishedCalendar[]> {
  return (await database.publishedCalendars.list()).filter((calendar) =>
    isAllowed(access, "read", protectedCalendar(calendar)),
  );
}

/** A calendar, or `null` if it does not exist or belongs to others. */
export async function getCalendar(
  database: Database,
  access: Access,
  id: string,
): Promise<PublishedCalendar | null> {
  const calendar = await database.publishedCalendars.get(id);
  return calendar && isAllowed(access, "read", protectedCalendar(calendar)) ? calendar : null;
}

/** The changes of a calendar that `getCalendar` has returned. */
export const listCalendarChanges = (
  database: Database,
  calendar: PublishedCalendar,
): Promise<Change[]> => changesOf(database, "PublishedCalendar", calendar);

/** A value of a filter with its name. Without one, the unit, source or place was deleted. */
export type FilterChoice = [value: string, label: string | null];

export interface FilterChoices {
  units: FilterChoice[];
  sources: FilterChoice[];
  places: FilterChoice[];
  categories: FilterChoice[];
}

/**
 * What a filter can be made of. Values of `filter` are always among them, so that a form does not
 * lose one: a filter with fewer fields could publish more events.
 */
export async function listFilterChoices(
  database: Database,
  access: Access,
  filter: EventFilter,
  now: Date,
): Promise<FilterChoices> {
  const [units, sources, places, categories] = await Promise.all([
    database.orgUnits.list(),
    database.sources.list(),
    database.places.list(),
    database.publicEvents.listCategories(now),
  ]);
  const withValues = (choices: FilterChoice[], values: string[], isName = false) => {
    const known = new Set(choices.map(([value]) => value));
    const others = [...new Set(values)].filter((value) => !known.has(value));
    return [...choices, ...others.map((value): FilterChoice => [value, isName ? value : null])];
  };
  const wantedSources = [...(filter.source ?? []), ...(filter["-source"] ?? [])];
  return {
    units: withValues([...unitLabels(units)], [...(filter.unit ?? []), ...(filter["-unit"] ?? [])]),
    sources: withValues(
      sources
        // The names of published sources are public, those of others are not.
        .filter(
          ({ id, publishPermission, ownerUnitId, defaultUnitId }) =>
            publishPermission !== null ||
            wantedSources.includes(id) ||
            isAllowed(access, "read", { type: "Source", ownerUnitId, defaultUnitId }),
        )
        .map(({ id, name }): FilterChoice => [id, name]),
      wantedSources,
    ),
    places: withValues(
      [...treeLabels(places)],
      [...(filter.place ?? []), ...(filter["-place"] ?? [])],
    ),
    categories: withValues(
      categories.map((name): FilterChoice => [name, name]),
      [...(filter.category ?? []), ...(filter["-category"] ?? [])],
      true,
    ),
  };
}

export interface CalendarPreview {
  items: (PublicOccurrence & { unit: string | null })[];
  hasMore: boolean;
}

/**
 * The next events that match. It needs no right, because they come from `publicEvents`, which has
 * only what everybody may see.
 */
export async function previewCalendar(
  database: Database,
  filter: EventFilter,
  now: Date,
): Promise<CalendarPreview> {
  const [{ items, next }, units] = await Promise.all([
    database.publicEvents.listOccurrences({ filters: [filter], from: now, limit: 20 }),
    database.orgUnits.list(),
  ]);
  const labels = unitLabels(units);
  return {
    items: items.map((item) => ({ ...item, unit: labels.get(item.event.unitId ?? "") ?? null })),
    hasMore: next !== null,
  };
}

/** @throws ReservedSlugError if the link belongs to something else */
export async function createCalendar(
  database: Database,
  access: Access,
  settings: CalendarSettings & Pick<PublishedCalendar, "slug">,
): Promise<PublishedCalendar> {
  authorize(access, "create", protectedCalendar(settings));
  try {
    return await database.transaction(async (repositories) => {
      await requireExisting(repositories, settings, {});
      const calendar = await repositories.publishedCalendars.create(settings);
      await repositories.auditLog.record({
        actorId: access.userId,
        action: "calendar.created",
        targetType: "PublishedCalendar",
        targetId: calendar.id,
        details: { ...forLog(settings), slug: settings.slug },
      });
      return calendar;
    });
  } catch (error) {
    if (isTaken(error)) throw new NameTakenError("Another calendar has this link");
    throw error;
  }
}

/** Changes what is given. The link stays, because subscribers use it. */
export const updateCalendar = (
  database: Database,
  access: Access,
  id: string,
  settings: Changes,
): Promise<PublishedCalendar> => change(database, access, id, settings);

/** Switches the link off, or on again. */
export const setCalendarEnabled = (
  database: Database,
  access: Access,
  { calendarId, enabled }: { calendarId: string; enabled: boolean },
): Promise<PublishedCalendar> => change(database, access, calendarId, { enabled });

export async function deleteCalendar(
  database: Database,
  access: Access,
  id: string,
): Promise<void> {
  await database.transaction(async ({ publishedCalendars, auditLog }) => {
    const calendar = await publishedCalendars.get(id);
    if (!calendar) throw new NotFoundError("The calendar does not exist");
    authorize(access, "delete", protectedCalendar(calendar));
    await publishedCalendars.delete(id);
    await auditLog.record({
      actorId: access.userId,
      action: "calendar.deleted",
      targetType: "PublishedCalendar",
      targetId: id,
      details: { name: calendar.name, slug: calendar.slug },
    });
  });
}

type Changes = Partial<CalendarSettings & Pick<PublishedCalendar, "enabled">>;

/** Saves what differs. */
function change(
  database: Database,
  access: Access,
  id: string,
  wanted: Changes,
): Promise<PublishedCalendar> {
  return database.transaction(async (repositories) => {
    const { publishedCalendars, auditLog } = repositories;
    const calendar = await publishedCalendars.get(id);
    if (!calendar) throw new NotFoundError("The calendar does not exist");
    authorize(
      access,
      "update",
      protectedCalendar(calendar),
      protectedCalendar({ ...calendar, ...wanted }),
    );
    const { enabled, ...settings }: Changes = Object.fromEntries(
      Object.entries(wanted).filter(
        ([field, value]) => asText(calendar[field as keyof Changes]) !== asText(value),
      ),
    );
    const details = forLog(settings);
    if (enabled === undefined && Object.keys(details).length === 0) return calendar;
    await requireExisting(repositories, { ...calendar, ...settings }, calendar.filter);
    const changed = await publishedCalendars.update(id, {
      ...settings,
      ...(enabled !== undefined && { enabled }),
    });
    if (!changed) throw new NotFoundError("The calendar does not exist");
    const record = (action: string, entries: Record<string, string>) =>
      auditLog.record({
        actorId: access.userId,
        action,
        targetType: "PublishedCalendar",
        targetId: id,
        details: entries,
      });
    if (Object.keys(details).length > 0) await record("calendar.updated", details);
    if (enabled !== undefined) await record(enabled ? "calendar.enabled" : "calendar.disabled", {});
    return changed;
  });
}

/** Refuses units and sources that do not exist, unless the filter had them before. */
async function requireExisting(
  { orgUnits, sources }: Repositories,
  { ownerUnitId, filter }: Pick<CalendarSettings, "ownerUnitId" | "filter">,
  previous: EventFilter,
): Promise<void> {
  const added = (field: "unit" | "source") => {
    const before = new Set([...(previous[field] ?? []), ...(previous[`-${field}`] ?? [])]);
    return [...(filter[field] ?? []), ...(filter[`-${field}`] ?? [])].filter(
      (id) => !before.has(id),
    );
  };
  const units = new Set((await orgUnits.list()).map(({ id }) => id));
  const known = new Set((await sources.list()).map(({ id }) => id));
  if (
    [ownerUnitId, ...added("unit")].some((id) => !units.has(id)) ||
    added("source").some((id) => !known.has(id))
  ) {
    throw new NotFoundError("A unit or a source does not exist");
  }
}

/** The same text for the same value, whatever the order of the fields in a filter. */
const asText = (value: unknown): string =>
  typeof value === "object" && value !== null
    ? JSON.stringify(Object.entries(value).toSorted(([a], [b]) => (a < b ? -1 : 1)))
    : String(value);

function forLog({ name, ownerUnitId, filter }: Partial<CalendarSettings>): Record<string, string> {
  return {
    ...(name !== undefined && { name }),
    ...(ownerUnitId !== undefined && { ownerUnitId }),
    ...(filter !== undefined && { filter: JSON.stringify(filter) }),
  };
}
