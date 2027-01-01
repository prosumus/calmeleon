import { Card, Link } from "@heroui/react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { adminAreaPath, adminGroups, isAreaOpen } from "../../src/admin/areas.ts";
import { Notice } from "../../src/components/notice.tsx";
import { PageHeader } from "../../src/components/page-header.tsx";
import { requireSession } from "../../src/server/current-user.ts";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin");
  return { title: t("title") };
}

export default async function AdminPage() {
  const { access } = await requireSession("/admin");
  const t = await getTranslations("admin");
  const areas = adminGroups
    .flatMap((group) => group.areas)
    .filter((area) => isAreaOpen(area, access));
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      {!access.isAdmin && access.unitIds.length === 0 && (
        <div className="mb-6">
          <Notice>{t("noRights")}</Notice>
        </div>
      )}
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {areas.map((area) => (
          <li key={area}>
            <Card className="h-full">
              <Link href={adminAreaPath(area)} className="font-semibold">
                {t(`areas.${area}.title`)}
              </Link>
              <p className="text-muted">{t(`areas.${area}.description`)}</p>
            </Card>
          </li>
        ))}
      </ul>
    </>
  );
}
