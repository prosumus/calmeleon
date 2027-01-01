import { getTranslations } from "next-intl/server";

import { areaPage } from "../../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../../src/admin/area-page.tsx";
import { CalendarForm } from "../../../../src/admin/calendars/calendar-form.tsx";
import { Notice } from "../../../../src/components/notice.tsx";
import { PageHeader } from "../../../../src/components/page-header.tsx";
import { listFilterChoices } from "../../../../src/server/calendars.ts";
import { listUnitChoices } from "../../../../src/server/units.ts";

export const generateMetadata = areaMetadata("calendars");

export default areaPage("calendars", async ({ database, access }) => {
  const [t, units, choices] = await Promise.all([
    getTranslations("admin.areas.calendars"),
    listUnitChoices(database, access),
    listFilterChoices(database, access, {}, new Date()),
  ]);
  return (
    <>
      <PageHeader title={t("add")} />
      {units.length === 0 ? (
        <Notice>{t("noUnits")}</Notice>
      ) : (
        <CalendarForm units={units} choices={choices} />
      )}
    </>
  );
});
