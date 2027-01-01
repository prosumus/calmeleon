import type { PublicEventDetails } from "@calmeleon/db";
import { Card, Link } from "@heroui/react";
import Linkify from "linkify-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import type { WithUnit } from "../server/public-calendar.ts";
import { chooseOccurrence, eventPath } from "./event-path.ts";
import { EventStatusChip } from "./event-status.tsx";
import { shownTime } from "../components/event-times.ts";

const MAX_DATES = 10;

/** Feeds can contain anything, so the links in a text are only web pages and say nothing for them. */
const linkOptions = {
  validate: { url: (value: string) => /^https?:\/\//i.test(value), email: false, mention: false },
  rel: "nofollow noopener noreferrer",
  className: "link break-all underline",
};

interface EventDetailsProps {
  details: WithUnit<PublicEventDetails>;
  /** Start of the date that was chosen in the calendar. */
  date: string | undefined;
  now: Date;
}

/** Everything that is public about an event, with the next dates if it repeats. */
export function EventDetails({ details, date, now }: EventDetailsProps) {
  const t = useTranslations("calendar");
  const time = useTranslations("calendar.times");
  const { event, unit, sources, occurrences } = details;
  const shown = chooseOccurrence(occurrences, date, now) ?? ownDate(details);
  const others = occurrences
    .filter(({ startsAt, endsAt }) => startsAt !== shown.startsAt && new Date(endsAt) > now)
    .slice(0, MAX_DATES);

  const when = (occurrence: typeof shown) => {
    const { key, day, start, end } = shownTime(occurrence);
    return t("event.date", { day, time: time(key, { start, end }) });
  };
  const rows: [string, ReactNode][] = [
    [t("event.when"), when(shown)],
    [t("event.where"), event.fullWhere],
    [
      t("event.map"),
      event.place?.mapUrl != null && (
        <Link href={event.place.mapUrl} rel={linkOptions.rel}>
          {t("event.openMap")}
        </Link>
      ),
    ],
    [t("event.unit"), unit?.name],
    [t("event.organizer"), event.organizerName],
    [t("event.categories"), event.categories.join(", ")],
    [
      t("event.website"),
      event.url !== null && (
        <Link href={event.url} rel={linkOptions.rel} className="break-all">
          {event.url}
        </Link>
      ),
    ],
    [t("event.sources", { count: sources.length }), sources.join(", ")],
  ];
  return (
    <div className="grid gap-6">
      <EventStatusChip status={event.status} />
      <Card>
        <dl className="grid gap-x-6 gap-y-2 break-words sm:grid-cols-[auto_1fr]">
          {rows
            .filter(([, value]) => ![undefined, null, false, ""].includes(value as string))
            .map(([label, value]) => (
              <div key={label} className="sm:contents">
                <dt className="text-muted">{label}</dt>
                <dd className="min-w-0">{value}</dd>
              </div>
            ))}
        </dl>
      </Card>
      {event.description !== null && (
        <section>
          <h2 className="mb-2 text-lg font-semibold">{t("event.description")}</h2>
          <p className="max-w-prose break-words whitespace-pre-line">
            <Linkify options={linkOptions}>{event.description}</Linkify>
          </p>
        </section>
      )}
      {event.seriesId !== null && (
        <p>
          {t("event.series")} <Link href={eventPath(event.seriesId)}>{t("event.toSeries")}</Link>
        </p>
      )}
      {others.length > 0 && (
        <section>
          <h2 className="mb-2 text-lg font-semibold">{t("event.dates")}</h2>
          <ul>
            {others.map((occurrence) => (
              <li key={occurrence.startsAt}>
                <Link href={eventPath(event.id, occurrence)} className="min-h-11">
                  {when(occurrence)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** For an event outside the stored window, which has no occurrences. */
function ownDate({ event: { time } }: PublicEventDetails) {
  return time.allDay
    ? {
        startsAt: `${time.startsOn}T00:00:00Z`,
        endsAt: `${time.endsOn}T00:00:00Z`,
        startsOn: time.startsOn,
        endsOn: time.endsOn,
      }
    : { startsAt: time.startsAt, endsAt: time.endsAt, startsOn: null, endsOn: null };
}
