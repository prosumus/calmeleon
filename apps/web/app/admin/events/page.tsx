import { areaPage } from "../../../src/admin/area-access.tsx";
import { areaMetadata, AreaPlaceholder } from "../../../src/admin/area-page.tsx";

export const generateMetadata = areaMetadata("events");

export default areaPage("events", () => <AreaPlaceholder area="events" />);
