import type { Metadata } from "next";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";

import { Notice } from "../components/notice.tsx";
import { PageHeader } from "../components/page-header.tsx";
import type { AdminArea } from "./areas.ts";

/** `generateMetadata` for the page of an area. */
export function areaMetadata(area: AdminArea): () => Promise<Metadata> {
  return async () => {
    const t = await getTranslations("admin.areas");
    return { title: t(`${area}.title`) };
  };
}

/** Stands in for an area until its issue replaces it with the real page. */
export function AreaPlaceholder({ area }: { area: AdminArea }) {
  const t = useTranslations("admin");
  return (
    <>
      <PageHeader title={t(`areas.${area}.title`)} description={t(`areas.${area}.description`)} />
      <Notice>{t("notAvailable")}</Notice>
    </>
  );
}
