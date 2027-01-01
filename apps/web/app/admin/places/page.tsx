import { areaPage } from "../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../src/admin/area-page.tsx";
import { PlaceList } from "../../../src/admin/places/place-list.tsx";
import { SHOWN_TEXTS } from "../../../src/admin/places/place-options.ts";
import { listPlaceTexts } from "../../../src/server/place-texts.ts";
import { listPlaces } from "../../../src/server/places.ts";

export const generateMetadata = areaMetadata("places");

export default areaPage("places", async ({ database, access }) => {
  const [places, texts] = await Promise.all([
    listPlaces(database, access),
    listPlaceTexts(database, access, new Date(), SHOWN_TEXTS),
  ]);
  return <PlaceList places={places} texts={texts} />;
});
