import { eventFilterSchema, type EventFilter } from "@calmeleon/core";
import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import type { Queries } from "./client.ts";

type Row = Scalars<Models.public_PublishedCalendar>;

/** A named filter with its own ICS link, `/feeds/<slug>.ics`. */
export interface PublishedCalendar extends Omit<Row, "filter"> {
  filter: EventFilter;
}

export type PublishedCalendarInput = Pick<
  PublishedCalendar,
  "slug" | "name" | "ownerUnitId" | "filter"
> &
  Partial<Pick<PublishedCalendar, "enabled">>;

/** `/feeds/events.ics` is the link for the filters of visitors. */
export const RESERVED_CALENDAR_SLUGS: readonly string[] = ["events"];

export class ReservedSlugError extends Error {
  override name = "ReservedSlugError";
}

const fromRow = ({ filter, ...row }: Row): PublishedCalendar => ({
  ...row,
  // Checked again, because a filter that is not understood must not publish everything.
  filter: eventFilterSchema.parse(filter),
});

const toColumn = (filter: EventFilter) => eventFilterSchema.parse(filter) as Row["filter"];

export function createPublishedCalendarRepository(db: Queries) {
  const calendars = db.orm.public.PublishedCalendar;

  return {
    /**
     * @throws ReservedSlugError if the link belongs to something else
     * @throws ZodError if the filter is not valid
     */
    async create({ filter, ...input }: PublishedCalendarInput): Promise<PublishedCalendar> {
      if (RESERVED_CALENDAR_SLUGS.includes(input.slug)) {
        throw new ReservedSlugError(`The name ${input.slug} is reserved`);
      }
      return fromRow(await calendars.create({ ...input, filter: toColumn(filter) }));
    },

    async get(id: string): Promise<PublishedCalendar | null> {
      const row = await calendars.first({ id });
      return row && fromRow(row);
    },

    /** Finds a calendar that is switched on by its link. */
    async getEnabled(slug: string): Promise<PublishedCalendar | null> {
      const row = await calendars.first({ slug, enabled: true });
      return row && fromRow(row);
    },

    async list(): Promise<PublishedCalendar[]> {
      const rows = await calendars.orderBy((calendar) => calendar.name.asc()).all();
      return rows.map(fromRow);
    },

    /** Changes everything but the slug, because subscribers use it. */
    async update(
      id: string,
      { filter, ...changes }: Partial<Omit<PublishedCalendarInput, "slug">>,
    ): Promise<PublishedCalendar | null> {
      const row = await calendars
        .where({ id })
        .updateFirst({ ...changes, ...(filter && { filter: toColumn(filter) }) });
      return row && fromRow(row);
    },

    async delete(id: string): Promise<boolean> {
      return (await calendars.where({ id }).deleteAndCount()) > 0;
    },
  };
}

export type PublishedCalendarRepository = ReturnType<typeof createPublishedCalendarRepository>;
