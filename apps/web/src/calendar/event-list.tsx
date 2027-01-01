import { Card, Link } from "@heroui/react";
import { useFormatter, useTranslations } from "next-intl";

import { Notice } from "../components/notice.tsx";
import { eventPath } from "./event-path.ts";
import { EventStatusChip } from "./event-status.tsx";
import { groupByDay, shownTime } from "../components/event-times.ts";
import type { CalendarEntry } from "./load-calendar.ts";

interface EventListProps {
  items: CalendarEntry[];
  from: Temporal.PlainDate;
  isFiltered: boolean;
  /** Address of the next page. */
  next: string | null;
  /** Address of the first page, if this is another one. */
  first: string | null;
}

/** The events by day, as far as they fit on one page. */
export function EventList({ items, from, isFiltered, next, first }: EventListProps) {
  const t = useTranslations("calendar.list");
  const format = useFormatter();
  return (
    <>
      <p role="status" className={items.length > 0 ? "mb-4 text-muted" : "sr-only"}>
        {t("count", { count: items.length })}
      </p>
      {items.length === 0 && <Notice>{isFiltered ? t("emptyFiltered") : t("empty")}</Notice>}
      <div className="grid gap-6">
        {groupByDay(items, from).map(({ day, items: entries }) => (
          <section key={day.getTime()} aria-labelledby={`day-${day.getTime()}`}>
            <h2 id={`day-${day.getTime()}`} className="mb-2 text-lg font-semibold">
              {format.dateTime(day, "fullDate")}
            </h2>
            <ul className="grid gap-2">
              {entries.map((entry) => (
                <li key={`${entry.event.id} ${entry.occurrence.startsAt}`}>
                  <Entry {...entry} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {(next ?? first) !== null && (
        <p className="mt-6 flex flex-wrap gap-x-6">
          {first !== null && (
            <Link href={first} className="min-h-11">
              {t("first")}
            </Link>
          )}
          {next !== null && (
            <Link href={next} className="min-h-11">
              {t("next")}
            </Link>
          )}
        </p>
      )}
    </>
  );
}

function Entry({ event, occurrence, unit }: CalendarEntry) {
  const t = useTranslations("calendar");
  const time = useTranslations("calendar.times");
  const { key, start, end } = shownTime(occurrence);
  const isCancelled = event.status === "cancelled";
  return (
    <Card className="grid min-w-0 gap-x-4 gap-y-1 break-words sm:grid-cols-[11rem_1fr]">
      <p>{time(key, { start, end })}</p>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2">
          <Link href={eventPath(event.id, occurrence)} className="font-semibold">
            <span className={isCancelled ? "line-through" : undefined}>
              {event.title ?? t("untitled")}
            </span>
          </Link>
          <EventStatusChip status={event.status} />
        </p>
        {event.location !== null && <p>{event.location}</p>}
        {unit && <p className="text-muted">{unit.name}</p>}
      </div>
    </Card>
  );
}
