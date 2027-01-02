import { adminPage } from "../../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../../src/admin/area-page.tsx";
import { RecordList } from "../../../../src/admin/feed-records/record-list.tsx";
import { unitLabels } from "../../../../src/admin/unit-labels.ts";
import { listFeedOrganizers } from "../../../../src/server/feed-records.ts";

export const generateMetadata = areaMetadata("units");

export default adminPage("units", async ({ database, access }) => {
  const records = await listFeedOrganizers(database, access);
  const labels = unitLabels(await database.orgUnits.list());
  return <RecordList kind="organizer" records={records} labels={labels} />;
});
