import { Card, Link } from "@heroui/react";
import type { Metadata } from "next";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";

import { adminAreaPath, adminGroups } from "../../src/admin/areas.ts";
import { PageHeader } from "../../src/components/page-header.tsx";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin");
  return { title: t("title") };
}

export default function AdminPage() {
  const t = useTranslations("admin");
  const areas = adminGroups.flatMap((group) => group.areas);
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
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
