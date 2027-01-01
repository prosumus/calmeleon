import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { Main } from "../../../src/components/main.tsx";
import { PageHeader } from "../../../src/components/page-header.tsx";
import { LinkLogin } from "../../../src/login/link-login.tsx";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("login.newPassword");
  return { title: t("title") };
}

export default async function PasswordLinkPage() {
  const t = await getTranslations("login.newPassword");
  return (
    <Main>
      <PageHeader title={t("title")} description={t("description")} />
      <LinkLogin />
    </Main>
  );
}
