import { Link } from "@heroui/react";
import { useTranslations } from "next-intl";

import { Notice } from "../components/notice.tsx";
import { EventList } from "./event-list.tsx";
import { FilterBar } from "./filter-bar.tsx";
import type { CalendarPage } from "./load-calendar.ts";
import { MapSection } from "./map-section.tsx";
import { MonthSection } from "./month-section.tsx";
import { SubscribeDialog } from "./subscribe-dialog.tsx";
import { calendarPath } from "./view-state.ts";
import { ViewSwitch } from "./view-switch.tsx";

/** The public calendar: the filter, and below it the list, the month or the map. */
export function CalendarView({ page }: { page: CalendarPage }) {
  const { state, filterQuery, units, places, categories, calendars, content } = page;
  return (
    <>
      <FilterBar
        units={units.map(({ path, label }) => ({ id: path, label }))}
        places={places}
        categories={categories.map((name) => ({ id: name, label: name }))}
      />
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <ViewSwitch state={state} />
        <SubscribeDialog
          filterQuery={filterQuery}
          calendars={calendars.map(({ slug, name, unit }) => ({ slug, name, unit: unit.name }))}
        />
      </div>
      {content.view === "invalid" && <InvalidFilter />}
      {content.view === "month" && <MonthSection content={content} state={state} />}
      {content.view === "map" && <MapSection content={content} isFiltered={filterQuery !== ""} />}
      {content.view === "list" && (
        <EventList
          items={content.items}
          from={content.from}
          isFiltered={filterQuery !== ""}
          next={content.nextCursor && calendarPath(state, { cursor: content.nextCursor })}
          first={state.cursor === null ? null : calendarPath(state, { cursor: null })}
        />
      )}
    </>
  );
}

function InvalidFilter() {
  const t = useTranslations("calendar");
  return (
    <Notice>
      {t("invalid")} <Link href="/">{t("filter.reset")}</Link>
    </Notice>
  );
}
