import { AreaPlaceholder, areaMetadata } from "../../../src/admin/area-page.tsx";

export const generateMetadata = areaMetadata("suggestions");

export default function SuggestionsPage() {
  return <AreaPlaceholder area="suggestions" />;
}
