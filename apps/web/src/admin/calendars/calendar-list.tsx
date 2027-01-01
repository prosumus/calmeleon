import type { PublishedCalendar } from "@calmeleon/db";
import { Card, Chip, Link } from "@heroui/react";
import { useTranslations } from "next-intl";

import { Notice } from "../../components/notice.tsx";
import { PageHeader } from "../../components/page-header.tsx";
import { adminAreaPath } from "../areas.ts";

interface CalendarListProps {
  calendars: readonly PublishedCalendar[];
  /** Names of the units by ID. */
  units: ReadonlyMap<string, string>;
  /** Whether the user has a unit that a new calendar could belong to. */
  canAdd: boolean;
}

export function CalendarList({ calendars, units, canAdd }: CalendarListProps) {
  const t = useTranslations("admin.areas.calendars");
  const path = adminAreaPath("calendars");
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
        {calendars.length === 0 && canAdd && <p>{t("empty")}</p>}
        <ul className="grid gap-3">
          {calendars.map(({ id, name, ownerUnitId, enabled }) => (
            <li key={id}>
              <Card>
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`${path}/${id}`} className="font-semibold">
                    {name}
                  </Link>
                  {!enabled && <Chip color="warning">{t("disabled")}</Chip>}
                </div>
                <p className="text-muted">{t("owner", { unit: units.get(ownerUnitId) ?? "" })}</p>
              </Card>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
