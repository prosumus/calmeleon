import { areaPage } from "../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../src/admin/area-page.tsx";
import { UnitList } from "../../../src/admin/units/unit-list.tsx";
import { unitTree } from "../../../src/admin/units/unit-tree.ts";
import { listEditableUnits, mayCreateOrganisation } from "../../../src/server/units.ts";

export const generateMetadata = areaMetadata("units");

export default areaPage("units", async ({ database, access }) => {
  const [units, editable] = await Promise.all([
    database.orgUnits.list(),
    listEditableUnits(database, access),
  ]);
  return (
    <UnitList
      tree={unitTree(units, editable)}
      canCreate={mayCreateOrganisation(access)}
      canLink={access.isAdmin}
    />
  );
});
