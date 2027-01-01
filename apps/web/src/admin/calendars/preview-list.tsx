import type { EventTime } from "@calmeleon/core";
import type { PublicOccurrence } from "@calmeleon/db";
import { useTranslations } from "next-intl";

import type { CalendarPreview } from "../../server/calendars.ts";
import { EventList } from "../sources/event-list.tsx";

/** The next events of a calendar. */
export function PreviewList({ items, hasMore }: CalendarPreview) {
  const t = useTranslations("admin.areas.calendars.preview");
  if (items.length === 0) return <p>{t("empty")}</p>;
  return (
    <div className="grid gap-3">
      <p className="text-muted">{t(hasMore ? "first" : "all", { count: items.length })}</p>
      <EventList
        events={items.map(({ event, occurrence, unit }) => ({
          key: `${event.id} ${occurrence.startsAt}`,
          title: event.title,
          time: timeOf(occurrence, event.timeZone),
          ...(unit !== null && { notes: <span className="text-muted">{unit}</span> }),
        }))}
      />
    </div>
  );
}

const timeOf = (
  { startsAt, endsAt, startsOn, endsOn }: PublicOccurrence["occurrence"],
  timeZone: string,
): EventTime =>
  startsOn !== null && endsOn !== null
    ? { allDay: true, startsOn, endsOn }
    : { allDay: false, startsAt, endsAt, timeZone };
