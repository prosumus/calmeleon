import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Notice } from "../components/notice.tsx";
import { PageHeader } from "../components/page-header.tsx";
import { requireSession, type Session } from "../server/current-user.ts";
import { type AdminArea, adminAreaPath, isAreaOpen } from "./areas.ts";

/**
 * Makes the page of an area, or a page below it: only for people who are logged in, and for
 * admins only where `areas.ts` says so. Every page of the administration is made with it.
 * What the page shows or changes still goes through `authorize`.
 */
export function areaPage<Props = object>(
  area: AdminArea,
  render: (session: Session, props: Props) => ReactNode | Promise<ReactNode>,
) {
  return async function AreaPage(props: Props) {
    const session = await requireSession(adminAreaPath(area));
    return isAreaOpen(area, session.access) ? (
      render(session, props)
    ) : (
      <AreaForbidden area={area} />
    );
  };
}

/** As `areaPage`, for a page that only admins may see although editors use the area. */
export function adminPage<Props = object>(...[area, render]: Parameters<typeof areaPage<Props>>) {
  return areaPage<Props>(area, (session, props) =>
    session.access.isAdmin ? render(session, props) : <AreaForbidden area={area} />,
  );
}

function AreaForbidden({ area }: { area: AdminArea }) {
  const t = useTranslations("admin");
  return (
    <>
      <PageHeader title={t(`areas.${area}.title`)} />
      <Notice>{t("forbidden")}</Notice>
    </>
  );
}
