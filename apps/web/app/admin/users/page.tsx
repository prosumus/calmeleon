import { AreaPlaceholder, areaMetadata } from "../../../src/admin/area-page.tsx";

export const generateMetadata = areaMetadata("users");

export default function UsersPage() {
  return <AreaPlaceholder area="users" />;
}
