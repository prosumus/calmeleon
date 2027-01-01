import { isAllowed } from "@calmeleon/core";
import { connection } from "next/server";

import { areaPage } from "../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../src/admin/area-page.tsx";
import { EventList } from "../../../src/admin/events/event-list.tsx";
import { readEventListQuery } from "../../../src/admin/events/event-query.ts";
import { unitLabels } from "../../../src/admin/unit-labels.ts";
import { listEvents } from "../../../src/server/events.ts";

const PAGE_SIZE = 50;

export const generateMetadata = areaMetadata("events");

export default areaPage(
  "events",
  async ({ database, access }, { searchParams }: { searchParams: Promise<unknown> }) => {
    await connection();
    const query = readEventListQuery(await searchParams);
    const { q: text, show: selection, page } = query;
    const [found, units] = await Promise.all([
      listEvents(database, access, { text, selection, page }, new Date(), PAGE_SIZE),
      database.orgUnits.list(),
    ]);
    return (
      <EventList
        {...found}
        query={query}
        pageSize={PAGE_SIZE}
        seesUnassigned={isAllowed(access, "read", { type: "Event", unitId: null })}
        units={unitLabels(units)}
      />
    );
  },
);
