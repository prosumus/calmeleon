import { Card, Chip, Link } from "@heroui/react";
import { useTranslations } from "next-intl";

import { Notice } from "../../components/notice.tsx";
import { PageHeader } from "../../components/page-header.tsx";
import type { SourceWithRun } from "../../server/sources.ts";
import { adminAreaPath } from "../areas.ts";
import { sourceStatus, statusColors } from "./source-status.ts";

interface SourceListProps {
  sources: readonly SourceWithRun[];
  /** Names of the units by ID. */
  units: ReadonlyMap<string, string>;
  /** Whether the user may add a source: to one of their units, or without one. */
  canAdd: boolean;
}

export function SourceList({ sources, units, canAdd }: SourceListProps) {
  const t = useTranslations("admin.areas.sources");
  const path = adminAreaPath("sources");
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <div className="grid gap-4">
        {canAdd ? (
          <p>
            <Link href={`${path}/new`} className="min-h-11 font-semibold">
              {t("add")}
            </Link>
          </p>
        ) : (
          <Notice>{t("noUnits")}</Notice>
        )}
        {sources.length === 0 && canAdd && <p>{t("empty")}</p>}
        <ul className="grid gap-3">
          {sources.map(({ source, lastRun }) => {
            const status = sourceStatus(source, lastRun);
            return (
              <li key={source.id}>
                <Card>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`${path}/${source.id}`} className="font-semibold">
                      {source.name}
                    </Link>
                    <Chip color={statusColors[status]}>{t(`status.${status}`)}</Chip>
                    {source.publishPermission === null && (
                      <Chip color="warning">{t("noPermission")}</Chip>
                    )}
                  </div>
                  <p className="flex flex-wrap gap-x-4 text-muted">
                    <span>
                      {source.ownerUnitId === null
                        ? t("noOwner")
                        : t("owner", { unit: units.get(source.ownerUnitId) ?? "" })}
                    </span>
                    {lastRun && <span>{t("sync.lastRun", { date: lastRun.startedAt })}</span>}
                  </p>
                </Card>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
