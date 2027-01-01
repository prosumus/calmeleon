"use client";

import { Button } from "@heroui/react";
import { useTranslations } from "next-intl";

import { Main } from "../src/components/main.tsx";
import { PageHeader } from "../src/components/page-header.tsx";

export default function ErrorPage({ reset }: { reset: () => void }) {
  const t = useTranslations("errors.unexpected");
  return (
    <Main>
      <PageHeader title={t("title")} description={t("description")} />
      <Button onPress={reset}>{t("retry")}</Button>
    </Main>
  );
}
