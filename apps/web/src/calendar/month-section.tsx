import type { PublicEvent } from "@calmeleon/db";
import { Link } from "@heroui/react";
import { useFormatter, useTranslations } from "next-intl";

import { Notice } from "../components/notice.tsx";
import { eventPath } from "./event-path.ts";
import { type CalendarPage, MAX_MONTH_EVENTS } from "./load-calendar.ts";
import { type MonthEntry, MonthView } from "./month-view.tsx";
import { calendarPath, type ViewState } from "./view-state.ts";

type Month = Extract<CalendarPage["content"], { view: "month" }>;

/** The month with its name and the links to others. */
export function MonthSection({ content, state }: { content: Month; state: ViewState }) {
  const t = useTranslations("calendar");
  const format = useFormatter();
  const { month, previous, next, day, items, isComplete } = content;
  const title = ({ title, status }: PublicEvent) =>
    status === "cancelled"
      ? t("month.cancelled", { title: title ?? t("untitled") })
      : (title ?? t("untitled"));
  const entries = items.map(({ event, occurrence }): MonthEntry => ({
    id: `${event.id} ${occurrence.startsAt}`,
    title: title(event),
    start: occurrence.startsOn ?? occurrence.startsAt,
    end: occurrence.endsOn ?? occurrence.endsAt,
    allDay: occurrence.startsOn !== null,
    url: eventPath(event.id, occurrence),
  }));
  return (
    <section aria-labelledby="month">
      <div className="mb-4 flex flex-wrap items-center gap-x-6">
        <h2 id="month" className="text-lg font-semibold" aria-live="polite">
          {format.dateTime(day, "month")}
        </h2>
        <Link href={calendarPath(state, { month: previous })} className="min-h-11">
          {t("month.previous")}
        </Link>
        <Link href={calendarPath(state, { month: null })} className="min-h-11">
          {t("month.current")}
        </Link>
        <Link href={calendarPath(state, { month: next })} className="min-h-11">
          {t("month.next")}
        </Link>
      </div>
      {!isComplete && (
        <div className="mb-4">
          <Notice>{t("month.tooMany", { count: MAX_MONTH_EVENTS })}</Notice>
        </div>
      )}
      <MonthView month={month} entries={entries} />
    </section>
  );
}
