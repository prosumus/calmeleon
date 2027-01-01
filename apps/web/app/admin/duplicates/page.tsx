import { areaPage } from "../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../src/admin/area-page.tsx";
import { DuplicateReview } from "../../../src/admin/duplicates/duplicate-review.tsx";
import { unitLabels } from "../../../src/admin/unit-labels.ts";
import { listDecisions, listPossibleDuplicates } from "../../../src/server/duplicates.ts";

const LIMIT = 50;

export const generateMetadata = areaMetadata("duplicates");

export default areaPage("duplicates", async ({ database, access }) => {
  const [possible, decisions, units] = await Promise.all([
    listPossibleDuplicates(database, access, LIMIT),
    listDecisions(database, access, LIMIT),
    database.orgUnits.list(),
  ]);
  return <DuplicateReview possible={possible} decisions={decisions} units={unitLabels(units)} />;
});
