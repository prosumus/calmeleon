import { notFound } from "next/navigation";
import { z } from "zod";

import { areaPage } from "../../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../../src/admin/area-page.tsx";
import { CalendarPage } from "../../../../src/admin/calendars/calendar-page.tsx";
import { unitLabels } from "../../../../src/admin/unit-labels.ts";
import {
  getCalendar,
  listCalendarChanges,
  listFilterChoices,
  previewCalendar,
} from "../../../../src/server/calendars.ts";

export const generateMetadata = areaMetadata("calendars");

export default areaPage(
  "calendars",
  async ({ database, access, appUrl }, { params }: { params: Promise<{ id: string }> }) => {
    const { id } = await params;
    const calendar = z.uuid().safeParse(id).success
      ? await getCalendar(database, access, id)
      : null;
    if (!calendar) notFound();
    const now = new Date();
    const [units, choices, preview, changes] = await Promise.all([
      database.orgUnits.list(),
      listFilterChoices(database, access, calendar.filter, now),
      previewCalendar(database, calendar.filter, now),
      listCalendarChanges(database, calendar),
    ]);
    return (
      <CalendarPage
        calendar={calendar}
        owner={unitLabels(units).get(calendar.ownerUnitId) ?? ""}
        feedUrl={`${appUrl}/feeds/${calendar.slug}.ics`}
        choices={choices}
        preview={preview}
        changes={changes}
      />
    );
  },
);
