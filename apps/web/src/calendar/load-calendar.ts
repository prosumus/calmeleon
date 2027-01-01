import { DEFAULT_TIME_ZONE, placeChains } from "@calmeleon/core";
import type { Database, OrgUnit, PublicOccurrence } from "@calmeleon/db";
import { createLoader, type SearchParams } from "nuqs/server";

import { type EventLocations, locateEvents } from "./event-locations.ts";
import { treeLabels, unitPathLabels } from "../admin/unit-labels.ts";
import { InvalidQueryError } from "../server/errors.ts";
import {
  listCalendars,
  listEvents,
  type PublicCalendar,
  type WithUnit,
} from "../server/public-calendar.ts";
import {
  type FilterQuery,
  filterQuerySchema,
  formatFilterQuery,
  toProblems,
} from "./event-query.ts";
import { dayAsDate, dayOf } from "../components/event-times.ts";
import { filterOf, viewParsers, type ViewState } from "./view-state.ts";

export const LIST_LENGTH = 50;
/** More would be too much for the browser, and nobody reads them. */
export const MAX_MONTH_EVENTS = 1_000;
/** Dates that the map looks at. A series needs one for each of its dates. */
export const MAX_MAP_DATES = 1_000;

export type CalendarEntry = WithUnit<PublicOccurrence>;

/** What the calendar page shows. */
export interface CalendarPage {
  state: ViewState;
  /** The filter as the query of an ICS link; empty without a filter. */
  filterQuery: string;
  units: { path: string; label: string }[];
  /** Where something takes place, and everything around it. */
  places: { id: string; label: string }[];
  categories: string[];
  calendars: PublicCalendar[];
  content:
    | { view: "invalid" }
    | { view: "list"; from: Temporal.PlainDate; items: CalendarEntry[]; nextCursor: string | null }
    | {
        view: "month";
        /** Such as `2027-03`. */
        month: string;
        previous: string;
        next: string;
        /** A day in it, for the heading. */
        day: Date;
        items: CalendarEntry[];
        isComplete: boolean;
      }
    | ({ view: "map"; isComplete: boolean } & EventLocations);
}

// Unlike the API, a page ignores parameters it does not know: others add them for statistics.
const loadState = createLoader(viewParsers);

export async function loadCalendar(
  database: Database,
  searchParams: SearchParams,
  now: Date,
): Promise<CalendarPage> {
  const state = loadState(searchParams);
  const { data: filter, error } = filterQuerySchema.safeParse(filterOf(state));
  const orgUnits = await database.orgUnits.list();
  const units = unitPathLabels(orgUnits);
  const today = dayOf(now);
  const page = {
    state,
    filterQuery: filter ? formatFilterQuery(filter) : "",
    units: Array.from(units, ([path, label]) => ({ path, label })),
    places: await listUsedPlaces(database, now),
    categories: await database.publicEvents.listCategories(now),
    calendars: await listCalendars(database),
  };
  try {
    if (error) throw new InvalidQueryError(toProblems(error));
    const content =
      state.view === "month"
        ? await loadMonth(database, filter, state.month ?? today.toString().slice(0, 7))
        : state.view === "map"
          ? await loadMap(database, filter, orgUnits, today)
          : await loadList(database, filter, state.cursor, today);
    return { ...page, content };
  } catch (problem) {
    if (!(problem instanceof InvalidQueryError)) throw problem;
    return { ...page, content: { view: "invalid" } };
  }
}

async function listUsedPlaces(database: Database, now: Date) {
  const [places, used] = await Promise.all([
    database.places.list(),
    database.publicEvents.listPlaceIds(now),
  ]);
  const chains = placeChains(places);
  const shown = new Set(used.flatMap((id) => (chains.get(id) ?? []).map((place) => place.id)));
  return Array.from(treeLabels(places), ([id, label]) => ({ id, label })).filter(({ id }) =>
    shown.has(id),
  );
}

async function loadList(
  database: Database,
  filter: FilterQuery,
  cursor: string | null,
  today: Temporal.PlainDate,
) {
  const { items, nextCursor } = await listEvents(database, {
    ...filter,
    from: startOf(today),
    limit: LIST_LENGTH,
    cursor: cursor ?? undefined,
  });
  return { view: "list", from: today, items, nextCursor } as const;
}

async function loadMonth(database: Database, filter: FilterQuery, month: string) {
  const first = Temporal.PlainDate.from(`${month}-01`);
  // The view has whole weeks, six at most.
  const monday = first.subtract({ days: first.dayOfWeek - 1 });
  const { items, nextCursor } = await listEvents(database, {
    ...filter,
    from: startOf(monday),
    to: startOf(monday.add({ weeks: 6 })),
    limit: MAX_MONTH_EVENTS,
  });
  const other = (months: number) => first.add({ months }).toString().slice(0, 7);
  return {
    view: "month",
    month,
    previous: other(-1),
    next: other(1),
    day: dayAsDate(first),
    items,
    isComplete: nextCursor === null,
  } as const;
}

async function loadMap(
  database: Database,
  filter: FilterQuery,
  units: readonly OrgUnit[],
  today: Temporal.PlainDate,
) {
  const { items, nextCursor } = await listEvents(database, {
    ...filter,
    from: startOf(today),
    limit: MAX_MAP_DATES,
  });
  return { view: "map", isComplete: nextCursor === null, ...locateEvents(items, units) } as const;
}

const startOf = (day: Temporal.PlainDate) =>
  new Date(day.toZonedDateTime(DEFAULT_TIME_ZONE).epochMilliseconds);
