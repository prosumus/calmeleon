import { notFound } from "next/navigation";
import { z } from "zod";

import { areaPage } from "../../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../../src/admin/area-page.tsx";
import { unitLabels } from "../../../../src/admin/unit-labels.ts";
import { UserRights } from "../../../../src/admin/users/user-rights.tsx";
import { getUserWithRights } from "../../../../src/server/rights.ts";

export const generateMetadata = areaMetadata("users");

export default areaPage(
  "users",
  async ({ database, access }, { params }: { params: Promise<{ id: string }> }) => {
    const { id } = await params;
    const [user, units] = await Promise.all([
      z.uuid().safeParse(id).success ? getUserWithRights(database, access, id) : null,
      database.orgUnits.list(),
    ]);
    if (!user) notFound();
    return <UserRights {...user} units={unitLabels(units)} isSelf={id === access.userId} />;
  },
);
