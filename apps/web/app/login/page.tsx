import { Button } from "@heroui/react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { Main } from "../../src/components/main.tsx";
import { Notice } from "../../src/components/notice.tsx";
import { PageHeader } from "../../src/components/page-header.tsx";
import { findSession } from "../../src/server/current-user.ts";
import { loginErrorKey } from "../../src/server/login-error.ts";
import { pathAfterLogin } from "../../src/server/login-path.ts";
import { getRuntime } from "../../src/server/runtime.ts";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("login");
  return { title: t("title") };
}

interface LoginPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { next, error } = await searchParams;
  const path = pathAfterLogin(next);
  if (await findSession()) redirect(path);

  const t = await getTranslations("login");
  const errorKey = loginErrorKey(error);
  return (
    <Main>
      <PageHeader title={t("title")} description={t("description")} />
      {getRuntime() ? (
        <form method="post" action="/login/start" className="flex flex-col items-start gap-4">
          {errorKey && (
            <p role="alert" className="text-danger">
              {t(`errors.${errorKey}`)}
            </p>
          )}
          <input type="hidden" name="next" value={path} />
          <Button type="submit">{t("submit")}</Button>
        </form>
      ) : (
        <Notice>{t("notConfigured")}</Notice>
      )}
    </Main>
  );
}
