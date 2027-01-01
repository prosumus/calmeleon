import type { ReactNode } from "react";

import { AdminNavigation } from "../../src/admin/admin-navigation.tsx";
import { Main } from "../../src/components/main.tsx";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <AdminNavigation />
      <Main>{children}</Main>
    </div>
  );
}
