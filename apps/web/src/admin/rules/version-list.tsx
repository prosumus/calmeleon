import type { StoredRuleSet } from "@calmeleon/db";
import { Card, Chip, Link } from "@heroui/react";
import { useTranslations } from "next-intl";

import { adminAreaPath } from "../areas.ts";

export type VersionInfo = Pick<StoredRuleSet, "id" | "version" | "status">;

const LIMIT = 20;

export function VersionStatus({ status }: Pick<VersionInfo, "status">) {
  const t = useTranslations("admin.areas.rules.status");
  return <Chip {...(status === "active" && { color: "success" as const })}>{t(status)}</Chip>;
}

/** The saved versions, newest first. The one in use is always among them. */
export function VersionList({ versions }: { versions: readonly StoredRuleSet[] }) {
  const t = useTranslations("admin.areas.rules.versions");
  const shown = versions.filter(({ status }, index) => index < LIMIT || status === "active");
  return (
    <section aria-labelledby="versions" className="mt-8 grid gap-3">
      <h2 id="versions" className="text-xl font-semibold">
        {t("title")}
      </h2>
      <p className="text-muted">
        {versions.length === 0 ? t("empty") : t("description")}{" "}
        {shown.length < versions.length &&
          t("limited", { shown: shown.length, count: versions.length })}
      </p>
      <ul className="grid gap-3">
        {shown.map(({ id, version, status, createdAt }) => (
          <li key={id}>
            <Card className="flex-row flex-wrap items-center gap-3">
              <Link href={`${adminAreaPath("rules")}/${id}`} className="font-semibold">
                {t("name", { version })}
              </Link>
              <VersionStatus status={status} />
              <span className="text-muted">{t("createdAt", { date: createdAt })}</span>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}
