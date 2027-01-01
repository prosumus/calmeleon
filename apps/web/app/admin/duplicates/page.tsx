import { AreaPlaceholder, areaMetadata } from "../../../src/admin/area-page.tsx";

export const generateMetadata = areaMetadata("duplicates");

export default function DuplicatesPage() {
  return <AreaPlaceholder area="duplicates" />;
}
