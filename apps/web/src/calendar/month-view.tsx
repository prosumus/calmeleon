"use client";

import "@fullcalendar/react/skeleton.css";
import "@fullcalendar/react/themes/classic/theme.css";
import "@fullcalendar/react/themes/classic/palette.css";
import "./month-view.css";

import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import germanLocale from "@fullcalendar/react/locales/de";
import classicTheme from "@fullcalendar/react/themes/classic";
import { useRouter } from "next/navigation";
import { useLocale, useTimeZone, useTranslations } from "next-intl";

export interface MonthEntry {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  url: string;
}

/** One month as a grid. The links around it change the month. */
export function MonthView({ month, entries }: { month: string; entries: MonthEntry[] }) {
  const t = useTranslations("calendar.month");
  const locale = useLocale();
  const timeZone = useTimeZone();
  const router = useRouter();
  return (
    <FullCalendar
      key={month}
      plugins={[dayGridPlugin, classicTheme]}
      locales={[germanLocale]}
      locale={locale}
      timeZone={timeZone}
      initialView="dayGridMonth"
      initialDate={`${month}-01`}
      headerToolbar={false}
      height="auto"
      dayMaxEvents={4}
      // Large enough for fingers, also on a phone.
      rowEventClass="min-h-6"
      listItemEventClass="min-h-6"
      moreLinkClass="min-h-6"
      moreLinkText={(count) => t("more", { count })}
      events={entries}
      eventClick={({ event, jsEvent }) => {
        // Otherwise the browser would load the page anew.
        if (jsEvent.ctrlKey || jsEvent.metaKey || jsEvent.shiftKey) return;
        jsEvent.preventDefault();
        router.push(event.url);
      }}
    />
  );
}
