import { notFound } from "next/navigation";
import { z } from "zod";

import { areaPage } from "../../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../../src/admin/area-page.tsx";
import { EventPage } from "../../../../src/admin/events/event-page.tsx";
import { getEventDetails } from "../../../../src/server/events.ts";

export const generateMetadata = areaMetadata("events");

export default areaPage(
  "events",
  async ({ database, access }, { params }: { params: Promise<{ id: string }> }) => {
    const { id } = await params;
    const details = z.uuid().safeParse(id).success
      ? await getEventDetails(database, access, id)
      : null;
    if (!details) notFound();
    return <EventPage {...details} />;
  },
);
