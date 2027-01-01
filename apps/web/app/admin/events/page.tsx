import { AreaPlaceholder, areaMetadata } from "../../../src/admin/area-page.tsx";

export const generateMetadata = areaMetadata("events");

export default function EventsPage() {
  return <AreaPlaceholder area="events" />;
}
