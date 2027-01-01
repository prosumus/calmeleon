import { areaPage } from "../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../src/admin/area-page.tsx";
import { SourceList } from "../../../src/admin/sources/source-list.tsx";
import { unitLabels } from "../../../src/admin/unit-labels.ts";
import { listSources, mayOmitUnit } from "../../../src/server/sources.ts";
import { listEditableUnits } from "../../../src/server/units.ts";

export const generateMetadata = areaMetadata("sources");

export default areaPage("sources", async ({ database, access }) => {
  const [sources, units, editable] = await Promise.all([
    listSources(database, access),
    database.orgUnits.list(),
    listEditableUnits(database, access),
  ]);
  return (
    <SourceList
      sources={sources}
      units={unitLabels(units)}
      canAdd={editable.length > 0 || mayOmitUnit(access)}
    />
  );
});
