import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { areaPage } from "../../../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../../../src/admin/area-page.tsx";
import { CalendarForm } from "../../../../../src/admin/calendars/calendar-form.tsx";
import { PageHeader } from "../../../../../src/components/page-header.tsx";
import { getCalendar, listFilterChoices } from "../../../../../src/server/calendars.ts";
import { listUnitChoices } from "../../../../../src/server/units.ts";

export const generateMetadata = areaMetadata("calendars");

export default areaPage(
  "calendars",
  async ({ database, access }, { params }: { params: Promise<{ id: string }> }) => {
    const { id } = await params;
    const calendar = z.uuid().safeParse(id).success
      ? await getCalendar(database, access, id)
      : null;
    if (!calendar) notFound();
    const [t, units, choices] = await Promise.all([
      getTranslations("admin.areas.calendars.form"),
      listUnitChoices(database, access),
      listFilterChoices(database, access, calendar.filter, new Date()),
    ]);
    return (
      <>
        <PageHeader title={t("editTitle")} description={calendar.name} />
        <CalendarForm calendar={calendar} units={units} choices={choices} />
      </>
    );
  },
);
