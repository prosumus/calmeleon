import { Link } from "@heroui/react";
import { useTranslations } from "next-intl";

import { shownTime } from "../components/event-times.ts";
import { Notice } from "../components/notice.tsx";
import type { LocatedEvent } from "./event-locations.ts";
import { eventPath } from "./event-path.ts";
import { EventStatusChip } from "./event-status.tsx";
import { type CalendarPage, MAX_MAP_DATES } from "./load-calendar.ts";
import { MapView } from "./map-view.tsx";

type MapContent = Extract<CalendarPage["content"], { view: "map" }>;

/** The map with a list of everything on it, and the events that have no position. */
export function MapSection({ content, isFiltered }: { content: MapContent; isFiltered: boolean }) {
  const t = useTranslations("calendar.map");
  const list = useTranslations("calendar.list");
  const { locations, missing, isComplete } = content;
  if (locations.length + missing.length === 0) {
    return <Notice>{isFiltered ? list("emptyFiltered") : list("empty")}</Notice>;
  }
  return (
    <div className="grid gap-6">
      {!isComplete && <Notice>{t("tooMany", { count: MAX_MAP_DATES })}</Notice>}
      {locations.length === 0 ? (
        // Without anything to show, nobody needs to load a map.
        <Notice>{t("empty")}</Notice>
      ) : (
        <MapView
          locations={locations.map(({ id, kind, latitude, longitude, events }) => ({
            ...{ id, kind, latitude, longitude },
            count: events.length,
          }))}
          details={Object.fromEntries(
            locations.map(({ id, kind, name, address, events }) => [
              id,
              <section key={id} aria-labelledby={`location-${id}`}>
                <h2 id={`location-${id}`} className="text-lg font-semibold">
                  {name ?? t("position")}
                </h2>
                {address !== null && <p className="whitespace-pre-line">{address}</p>}
                {kind === "organisation" && <p className="text-muted">{t("organisation")}</p>}
                <EventRows events={events} at={name} />
              </section>,
            ]),
          )}
        />
      )}
      {missing.length > 0 && (
        <section aria-labelledby="missing">
          <h2 id="missing" className="text-lg font-semibold">
            {t("missing", { count: missing.length })}
          </h2>
          <p className="text-muted">{t("missingHint")}</p>
          <EventRows events={missing} />
        </section>
      )}
    </div>
  );
}

/** @param at what the heading above says already */
function EventRows({ events, at = null }: { events: LocatedEvent[]; at?: string | null }) {
  return (
    <ul className="mt-2 grid gap-2">
      {events.map((event) => (
        <li key={event.event.id} className="min-w-0 break-words">
          <EventRow {...event} at={at} />
        </li>
      ))}
    </ul>
  );
}

function EventRow({ event, occurrence, more, at }: LocatedEvent & { at: string | null }) {
  const t = useTranslations("calendar");
  const time = useTranslations("calendar.times");
  const { key, day, start, end } = shownTime(occurrence);
  return (
    <>
      <p className="flex flex-wrap items-center gap-2">
        <Link href={eventPath(event.id, occurrence)} className="min-h-6 font-semibold">
          <span className={event.status === "cancelled" ? "line-through" : undefined}>
            {event.title ?? t("untitled")}
          </span>
        </Link>
        <EventStatusChip status={event.status} />
      </p>
      <p>
        {t("event.date", { day, time: time(key, { start, end }) })}
        {more > 0 && ` ${t("map.more", { count: more })}`}
      </p>
      {event.where !== null && event.where !== event.place?.label && event.where !== at && (
        <p>{event.where}</p>
      )}
    </>
  );
}
