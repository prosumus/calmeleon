import { notFound } from "next/navigation";
import { z } from "zod";

import { adminPage } from "../../../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../../../src/admin/area-page.tsx";
import { RecordPage } from "../../../../../src/admin/feed-records/record-page.tsx";
import { getFeedOrganizer } from "../../../../../src/server/feed-records.ts";

export const generateMetadata = areaMetadata("units");

export default adminPage(
  "units",
  async ({ database, access }, { params }: { params: Promise<{ id: string }> }) => {
    const { id } = await params;
    const record = z.uuid().safeParse(id).success
      ? await getFeedOrganizer(database, access, id)
      : null;
    if (!record) notFound();
    return <RecordPage kind="organizer" {...record} />;
  },
);
