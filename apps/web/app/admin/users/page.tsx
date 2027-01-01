import { areaPage } from "../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../src/admin/area-page.tsx";
import { unitLabels } from "../../../src/admin/unit-labels.ts";
import { UserList } from "../../../src/admin/users/user-list.tsx";
import { listUsersWithRights } from "../../../src/server/rights.ts";

export const generateMetadata = areaMetadata("users");

export default areaPage("users", async ({ database, access }) => {
  const [users, units] = await Promise.all([
    listUsersWithRights(database, access),
    database.orgUnits.list(),
  ]);
  return <UserList users={users} units={unitLabels(units)} />;
});
