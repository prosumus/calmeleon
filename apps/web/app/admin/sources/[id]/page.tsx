import { notFound } from "next/navigation";
import { z } from "zod";

import { areaPage } from "../../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../../src/admin/area-page.tsx";
import { SourcePage } from "../../../../src/admin/sources/source-page.tsx";
import { unitLabels } from "../../../../src/admin/unit-labels.ts";
import { getSourceDetails } from "../../../../src/server/sources.ts";

export const generateMetadata = areaMetadata("sources");

export default areaPage(
  "sources",
  async ({ database, access }, { params }: { params: Promise<{ id: string }> }) => {
    const { id } = await params;
    const [details, units] = await Promise.all([
      z.uuid().safeParse(id).success ? getSourceDetails(database, access, id, new Date()) : null,
      database.orgUnits.list(),
    ]);
    if (!details) notFound();
    return <SourcePage {...details} units={unitLabels(units)} />;
  },
);
