import { areaPage } from "../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../src/admin/area-page.tsx";
import { PlaceList } from "../../../src/admin/places/place-list.tsx";
import { listPlaces } from "../../../src/server/places.ts";

export const generateMetadata = areaMetadata("places");

export default areaPage("places", async ({ database, access }) => (
  <PlaceList places={await listPlaces(database, access)} />
));
