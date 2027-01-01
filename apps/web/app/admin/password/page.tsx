import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { PageHeader } from "../../../src/components/page-header.tsx";
import { ChangePasswordForm } from "../../../src/login/login-form.tsx";
import { requireSession } from "../../../src/server/current-user.ts";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("login.change");
  return { title: t("title") };
}

export default async function PasswordPage() {
  const { user } = await requireSession("/admin/password");
  const t = await getTranslations("login.change");
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <ChangePasswordForm username={user.username ?? ""} />
    </>
  );
}
