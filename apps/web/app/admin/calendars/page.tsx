import { areaPage } from "../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../src/admin/area-page.tsx";
import { CalendarList } from "../../../src/admin/calendars/calendar-list.tsx";
import { unitLabels } from "../../../src/admin/unit-labels.ts";
import { listEditableCalendars } from "../../../src/server/calendars.ts";
import { listEditableUnits } from "../../../src/server/units.ts";

export const generateMetadata = areaMetadata("calendars");

export default areaPage("calendars", async ({ database, access }) => {
  const [calendars, units, editable] = await Promise.all([
    listEditableCalendars(database, access),
    database.orgUnits.list(),
    listEditableUnits(database, access),
  ]);
  return (
    <CalendarList calendars={calendars} units={unitLabels(units)} canAdd={editable.length > 0} />
  );
});
