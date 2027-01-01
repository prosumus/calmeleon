import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import type { SearchParams } from "nuqs/server";

import { CalendarView } from "../src/calendar/calendar-view.tsx";
import { loadCalendar } from "../src/calendar/load-calendar.ts";
import { Main } from "../src/components/main.tsx";
import { Notice } from "../src/components/notice.tsx";
import { PageHeader } from "../src/components/page-header.tsx";
import { getDatabase } from "../src/server/database.ts";

interface Props {
  searchParams: Promise<SearchParams>;
}

export default async function CalendarPage({ searchParams }: Props) {
  await connection(); // Rendered per request, or "today" would be the day of the build.
  const t = await getTranslations("calendar");
  const now = new Date();
  const database = getDatabase();
  return (
    <Main>
      <PageHeader title={t("title")} description={t("today", { date: now })} />
      {database ? (
        <CalendarView page={await loadCalendar(database, await searchParams, now)} />
      ) : (
        <Notice>{t("notSetUp")}</Notice>
      )}
    </Main>
  );
}
