import { AreaPlaceholder, areaMetadata } from "../../../src/admin/area-page.tsx";

export const generateMetadata = areaMetadata("calendars");

export default function CalendarsPage() {
  return <AreaPlaceholder area="calendars" />;
}
