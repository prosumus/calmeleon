import type { StoredRuleSet } from "@calmeleon/db";
import { Card, Link, Spinner } from "@heroui/react";
import { useTranslations } from "next-intl";
import { type ReactNode, Suspense } from "react";

import { PageHeader } from "../../components/page-header.tsx";
import { adminAreaPath } from "../areas.ts";
import { ActivateVersion } from "./activate-version.tsx";
import { VersionStatus } from "./version-list.tsx";

interface VersionPageProps {
  version: StoredRuleSet;
  /** What would change with this version. Shown as soon as it is calculated. */
  preview: ReactNode;
}

/** One version of the rules, with its preview and the button that puts it into use. */
export function VersionPage({
  version: { id, version, status, ...dates },
  preview,
}: VersionPageProps) {
  const t = useTranslations("admin.areas.rules");
  const path = adminAreaPath("rules");
  return (
    <>
      <PageHeader title={t("versions.name", { version })} />
      <div className="grid gap-6">
        <div className="flex flex-wrap items-center gap-3">
          <VersionStatus status={status} />
          <span className="text-muted">{t("versions.createdAt", { date: dates.createdAt })}</span>
          {dates.activatedAt && (
            <span className="text-muted">
              {t("versions.activatedAt", { date: dates.activatedAt })}
            </span>
          )}
          <Link href={`${path}?version=${id}`}>{t("versions.edit")}</Link>
          <Link href={path}>{t("versions.toList")}</Link>
        </div>
        {status === "active" ? (
          <Card role="status">
            <p>{t("versions.inUse")}</p>
          </Card>
        ) : (
          <Suspense
            fallback={
              <Card role="status" className="flex-row items-center gap-3">
                <Spinner size="sm" />
                <p>{t("preview.loading")}</p>
              </Card>
            }
          >
            {preview}
            <ActivateVersion ruleSetId={id} />
          </Suspense>
        )}
      </div>
    </>
  );
}
