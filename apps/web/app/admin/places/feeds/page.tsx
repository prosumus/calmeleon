import { adminPage } from "../../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../../src/admin/area-page.tsx";
import { RecordList } from "../../../../src/admin/feed-records/record-list.tsx";
import { treeLabels } from "../../../../src/admin/unit-labels.ts";
import { listFeedPlaces } from "../../../../src/server/feed-records.ts";

export const generateMetadata = areaMetadata("places");

export default adminPage("places", async ({ database, access }) => {
  const records = await listFeedPlaces(database, access);
  const labels = treeLabels(await database.places.list());
  return <RecordList kind="place" records={records} labels={labels} />;
});
