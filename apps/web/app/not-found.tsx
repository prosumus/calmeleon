import { Link } from "@heroui/react";
import type { Metadata } from "next";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";

import { Main } from "../src/components/main.tsx";
import { PageHeader } from "../src/components/page-header.tsx";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("errors.notFound");
  return { title: t("title") };
}

export default function NotFound() {
  const t = useTranslations("errors.notFound");
  return (
    <Main>
      <PageHeader title={t("title")} description={t("description")} />
      <Link href="/" className="underline">
        {t("toStart")}
      </Link>
    </Main>
  );
}
