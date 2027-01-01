import type { SourceEvent } from "@calmeleon/core";
import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";

interface EventListProps {
  events: readonly {
    key: string;
    title: string | null;
    time: SourceEvent["time"];
    notes?: ReactNode;
  }[];
}

/** Title and time of events as a source delivers them. */
export function EventList({ events }: EventListProps) {
  const t = useTranslations("admin.areas.sources.events");
  return (
    <ul className="grid gap-2">
      {events.map(({ key, title, time, notes }) => (
        <li key={key} className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="min-w-0 font-semibold break-words">{title ?? t("untitled")}</span>
          <span className="text-muted">
            <EventTime time={time} />
          </span>
          {notes}
        </li>
      ))}
    </ul>
  );
}

function EventTime({ time }: { time: SourceEvent["time"] }) {
  const t = useTranslations("admin.areas.sources.events");
  const format = useFormatter();
  if (!time.allDay) return format.dateTime(new Date(time.startsAt), "dateTime");
  // This also runs in browsers, and not all of them know Temporal. Noon in UTC is on the same day
  // in the time zone of the website.
  const noon = (date: string, days = 0) => Date.parse(`${date}T12:00:00Z`) + days * 86_400_000;
  const start = format.dateTime(noon(time.startsOn), "date");
  const end = format.dateTime(noon(time.endsOn, -1), "date");
  return start === end ? start : t("range", { start, end });
}
