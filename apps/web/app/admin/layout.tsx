import type { ReactNode } from "react";

import { AdminNavigation } from "../../src/admin/admin-navigation.tsx";
import { SessionBar } from "../../src/admin/session-bar.tsx";
import { Main } from "../../src/components/main.tsx";
import { findSession } from "../../src/server/current-user.ts";

// The pages below check the login themselves; see requireSession.
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await findSession();
  return (
    <>
      {session && <SessionBar name={session.user.name} />}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
        {session && <AdminNavigation isAdmin={session.access.isAdmin} />}
        <Main>{children}</Main>
      </div>
    </>
  );
}
