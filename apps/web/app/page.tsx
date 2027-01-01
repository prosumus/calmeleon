import { connection } from "next/server";
import { getTranslations } from "next-intl/server";

import { Main } from "../src/components/main.tsx";
import { Notice } from "../src/components/notice.tsx";
import { PageHeader } from "../src/components/page-header.tsx";

export default async function StartPage() {
  await connection(); // Rendered per request, or "today" would be the day of the build.
  const t = await getTranslations("start");
  return (
    <Main>
      <PageHeader title={t("title")} description={t("today", { date: new Date() })} />
      <Notice>{t("empty")}</Notice>
    </Main>
  );
}
