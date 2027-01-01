import type { CorrectableValues, CorrectionField, EventTime } from "@calmeleon/core";
import { useFormatter, useTranslations } from "next-intl";

/** When an event takes place, in the time zone of the website. */
export function EventTimeText({ time }: { time: EventTime }) {
  const t = useTranslations("admin.areas.events");
  const format = useFormatter();
  if (!time.allDay) {
    const [start, end] = [new Date(time.startsAt), new Date(time.endsAt)];
    const from = format.dateTime(start, "dateTime");
    if (time.startsAt === time.endsAt) return from;
    const isSameDay = format.dateTime(start, "date") === format.dateTime(end, "date");
    return t("range", { start: from, end: format.dateTime(end, isSameDay ? "time" : "dateTime") });
  }
  // Noon in UTC is on the same day in the time zone of the website.
  const noon = (day: Temporal.PlainDate) => new Date(`${day.toString()}T12:00:00Z`);
  const start = format.dateTime(noon(Temporal.PlainDate.from(time.startsOn)), "date");
  const last = Temporal.PlainDate.from(time.endsOn).subtract({ days: 1 });
  const end = format.dateTime(noon(last), "date");
  return start === end ? start : t("range", { start, end });
}

interface FieldValueProps {
  field: CorrectionField;
  /** A value of this field. */
  value: unknown;
  /** Names of the units by ID. */
  units: ReadonlyMap<string, string>;
}

/** The value of one field, as people read it. */
export function FieldValue({ field, value, units }: FieldValueProps) {
  const t = useTranslations("admin.areas.events");
  const known = { [field]: value } as Partial<CorrectableValues>;
  if (known.time) return <EventTimeText time={known.time} />;
  if (known.status) return t(`status.${known.status}`);
  if (known.visibility) return t(`visibility.${known.visibility}`);
  if (field === "unitId") return units.get(known.unitId ?? "") ?? t("noUnit");
  const text = known.categories ? known.categories.join(", ") : (value as string | null);
  return text ? <span className="whitespace-pre-line">{text}</span> : t("nothing");
}
