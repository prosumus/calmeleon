import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { Main } from "../../src/components/main.tsx";
import { Notice } from "../../src/components/notice.tsx";
import { PageHeader } from "../../src/components/page-header.tsx";
import { LoginForm, SetupForm } from "../../src/login/login-form.tsx";
import { findSession } from "../../src/server/current-user.ts";
import { pathAfterLogin } from "../../src/server/login-path.ts";
import { getRuntime } from "../../src/server/runtime.ts";
import { isSetupOpen } from "../../src/server/setup.ts";
import { ADMIN_USERNAME } from "../../src/server/username.ts";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("login");
  return { title: t("title") };
}

interface LoginPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const next = pathAfterLogin((await searchParams)["next"]);
  if (await findSession()) redirect(next);

  const t = await getTranslations("login");
  const runtime = getRuntime();
  if (runtime && (await isSetupOpen(runtime.database))) {
    return (
      <Main>
        <PageHeader title={t("setup.title")} description={t("setup.description")} />
        {runtime.settings.setupCode === null ? (
          <Notice>{t("setup.noCode")}</Notice>
        ) : (
          <SetupForm username={ADMIN_USERNAME} next={next} />
        )}
      </Main>
    );
  }
  return (
    <Main>
      <PageHeader title={t("title")} description={t("description")} />
      {runtime ? <LoginForm next={next} /> : <Notice>{t("notConfigured")}</Notice>}
    </Main>
  );
}
