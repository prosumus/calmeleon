import { notFound } from "next/navigation";
import { z } from "zod";

import { areaPage } from "../../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../../src/admin/area-page.tsx";
import { PlacePage } from "../../../../src/admin/places/place-page.tsx";
import { canLookUpAddresses } from "../../../../src/server/address-lookup.ts";
import { getPlaceDetails } from "../../../../src/server/places.ts";

export const generateMetadata = areaMetadata("places");

export default areaPage(
  "places",
  async ({ database, access }, { params }: { params: Promise<{ id: string }> }) => {
    const { id } = await params;
    const details = z.uuid().safeParse(id).success
      ? await getPlaceDetails(database, access, id)
      : null;
    if (!details) notFound();
    return <PlacePage {...details} canLookUp={canLookUpAddresses()} />;
  },
);
