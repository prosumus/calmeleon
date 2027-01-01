import { AreaPlaceholder, areaMetadata } from "../../../src/admin/area-page.tsx";

export const generateMetadata = areaMetadata("api-tokens");

export default function ApiTokensPage() {
  return <AreaPlaceholder area="api-tokens" />;
}
