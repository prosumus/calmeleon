import { AreaPlaceholder, areaMetadata } from "../../../src/admin/area-page.tsx";

export const generateMetadata = areaMetadata("rules");

export default function RulesPage() {
  return <AreaPlaceholder area="rules" />;
}
