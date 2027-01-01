import { Chip } from "@heroui/react";
import { useTranslations } from "next-intl";

import { EventTime } from "../../components/event-time.tsx";
import type { ComparedEvent } from "../../server/duplicates.ts";

interface ComparedEventsProps {
  events: [ComparedEvent, ComparedEvent];
  /** Names of the units by ID. */
  units: ReadonlyMap<string, string>;
}

/** Two events next to each other, or below each other on a phone. */
export function ComparedEvents({ events, units }: ComparedEventsProps) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {events.map((event, index) => (
        <EventDetails key={index} {...event} units={units} />
      ))}
    </div>
  );
}

function EventDetails({
  event: { title, location, time, recurrence, visibility },
  sourceName,
  unitId,
  units,
}: ComparedEvent & { units: ComparedEventsProps["units"] }) {
  const t = useTranslations("admin.areas.duplicates.event");
  const details = [
    [t("location"), location ?? t("unknown")],
    [t("source"), sourceName],
    [t("unit"), (unitId !== null && units.get(unitId)) || t("noUnit")],
  ] as const;
  return (
    <div className="min-w-0 break-words">
      <h3 className="font-semibold">{title ?? t("noTitle")}</h3>
      <p>
        <EventTime time={time} />
      </p>
      <p className="flex flex-wrap gap-2">
        {recurrence && <Chip>{t("series")}</Chip>}
        {visibility !== "public" && <Chip>{t("notPublic")}</Chip>}
      </p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3">
        {details.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted">{label}</dt>
            <dd className="min-w-0">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
