import { notFound } from "next/navigation";
import { z } from "zod";

import { areaPage } from "../../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../../src/admin/area-page.tsx";
import { UnitPage } from "../../../../src/admin/units/unit-page.tsx";
import { canLookUpAddresses } from "../../../../src/server/address-lookup.ts";
import { getUnitDetails } from "../../../../src/server/units.ts";

export const generateMetadata = areaMetadata("units");

export default areaPage(
  "units",
  async ({ database, access }, { params }: { params: Promise<{ id: string }> }) => {
    const { id } = await params;
    const details = z.uuid().safeParse(id).success
      ? await getUnitDetails(database, access, id)
      : null;
    if (!details) notFound();
    return <UnitPage {...details} canLookUp={canLookUpAddresses()} />;
  },
);
