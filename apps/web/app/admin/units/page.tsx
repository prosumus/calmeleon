import { AreaPlaceholder, areaMetadata } from "../../../src/admin/area-page.tsx";

export const generateMetadata = areaMetadata("units");

export default function UnitsPage() {
  return <AreaPlaceholder area="units" />;
}
