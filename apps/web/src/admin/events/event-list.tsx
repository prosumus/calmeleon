import { toTime } from "@calmeleon/db";
import type { FoundEvent } from "@calmeleon/db";
import { Button, Card, Link } from "@heroui/react";
import { useTranslations } from "next-intl";

import { EventTime } from "../../components/event-time.tsx";
import { Notice } from "../../components/notice.tsx";
import { PageHeader } from "../../components/page-header.tsx";
import { adminAreaPath } from "../areas.ts";
import { TextInput } from "../text-input.tsx";
import { EventChips } from "./event-chips.tsx";
import { type EventListQuery, eventListPath, selections } from "./event-query.ts";

interface EventListProps {
  query: EventListQuery;
  items: readonly FoundEvent[];
  /** How many events there are on all pages. */
  count: number;
  pageSize: number;
  /** Whether the user sees events without a unit. */
  seesUnassigned: boolean;
  /** Names of the units by ID. */
  units: ReadonlyMap<string, string>;
}

/** The events that the user may edit, with a search. */
export function EventList({
  query,
  items,
  count,
  pageSize,
  seesUnassigned,
  units,
}: EventListProps) {
  const t = useTranslations("admin.areas.events");
  const pages = Math.ceil(count / pageSize);
  const shown = selections.filter((show) => show !== "without-unit" || seesUnassigned);
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <div className="grid gap-5">
        <search>
          <form action={adminAreaPath("events")} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="show" value={query.show} />
            <TextInput
              key={query.q}
              label={t("list.search")}
              name="q"
              type="search"
              maxLength={200}
              defaultValue={query.q}
            />
            <Button type="submit" variant="secondary">
              {t("list.submit")}
            </Button>
          </form>
        </search>
        <nav aria-label={t("list.selection")} className="flex flex-wrap gap-x-5 gap-y-2">
          {shown.map((show) => (
            <Link
              key={show}
              href={eventListPath({ ...query, show, page: 1 })}
              className="min-h-8 aria-[current]:font-semibold aria-[current]:underline"
              {...(show === query.show && { "aria-current": "page" })}
            >
              {t(`list.show.${show}`)}
            </Link>
          ))}
        </nav>
        {items.length === 0 ? (
          <Notice>{t("list.empty")}</Notice>
        ) : (
          <p className="text-muted">{t("list.count", { count })}</p>
        )}
        <ul className="grid gap-3">
          {items.map(({ event, next }) => (
            <li key={event.id}>
              <Card>
                <Link
                  href={`${adminAreaPath("events")}/${event.id}`}
                  className="min-w-0 font-semibold break-words"
                >
                  {event.title || t("noTitle")}
                </Link>
                <p>
                  <EventTime time={toTime({ ...event, ...next })} />
                </p>
                <p className="break-words text-muted">
                  {units.get(event.unitId ?? "") ?? t("noUnit")}
                </p>
                <p className="flex flex-wrap gap-2 empty:hidden">
                  <EventChips event={event} />
                </p>
              </Card>
            </li>
          ))}
        </ul>
        {pages > 1 && (
          <nav aria-label={t("list.pages")} className="flex flex-wrap items-center gap-4">
            {query.page > 1 && (
              <Link href={eventListPath({ ...query, page: query.page - 1 })} className="min-h-8">
                {t("list.previous")}
              </Link>
            )}
            <span>{t("list.page", { page: query.page, pages })}</span>
            {query.page < pages && (
              <Link href={eventListPath({ ...query, page: query.page + 1 })} className="min-h-8">
                {t("list.next")}
              </Link>
            )}
          </nav>
        )}
      </div>
    </>
  );
}
