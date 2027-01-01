import { AreaPlaceholder, areaMetadata } from "../../../src/admin/area-page.tsx";

export const generateMetadata = areaMetadata("sources");

export default function SourcesPage() {
  return <AreaPlaceholder area="sources" />;
}
