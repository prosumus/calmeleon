import type { PublishedCalendar } from "@calmeleon/db";
import { Link } from "@heroui/react";
import { useTranslations } from "next-intl";

import { Notice } from "../../components/notice.tsx";
import { PageHeader } from "../../components/page-header.tsx";
import type { CalendarPreview, FilterChoices } from "../../server/calendars.ts";
import type { Change } from "../../server/changes.ts";
import { ActionForm } from "../action-form.tsx";
import { adminAreaPath } from "../areas.ts";
import { ChangeSection } from "../changes/change-section.tsx";
import { DeleteForm } from "../delete-form.tsx";
import { Section } from "../section.tsx";
import { deleteCalendarAction, setCalendarEnabledAction } from "./actions.ts";
import { FeedLink } from "./feed-link.tsx";
import { FilterSummary } from "./filter-summary.tsx";
import { PreviewList } from "./preview-list.tsx";

interface CalendarPageProps {
  calendar: PublishedCalendar;
  /** Name of the responsible unit. */
  owner: string;
  feedUrl: string;
  choices: FilterChoices;
  preview: CalendarPreview;
  changes: readonly Change[];
}

/** One published calendar with its link, its filter and its next events. */
export function CalendarPage({
  calendar: { id, name, enabled, filter },
  owner,
  feedUrl,
  choices,
  preview,
  changes,
}: CalendarPageProps) {
  const t = useTranslations("admin.areas.calendars");
  return (
    <>
      <PageHeader title={name} description={t("owner", { unit: owner })} />
      <div className="grid gap-6">
        {!enabled && <Notice>{t("disabledHint")}</Notice>}
        <Section title={t("link.title")}>
          <FeedLink url={feedUrl} />
          <ActionForm
            action={setCalendarEnabledAction}
            values={{ calendarId: id, enabled: String(!enabled) }}
            submit={enabled ? t("link.disable") : t("link.enable")}
          />
        </Section>
        <Section title={t("form.filter")}>
          <FilterSummary filter={filter} choices={choices} />
          <p>
            <Link href={`${adminAreaPath("calendars")}/${id}/edit`} className="min-h-11">
              {t("edit")}
            </Link>
          </p>
        </Section>
        <Section title={t("preview.title")}>
          <PreviewList {...preview} />
        </Section>
        <ChangeSection changes={changes} />
        <Section title={t("delete.title")}>
          <p>{t("delete.description")}</p>
          <DeleteForm
            action={deleteCalendarAction}
            id={id}
            name={name}
            submit={t("delete.title")}
            description={t("delete.description")}
            confirm={t("delete.confirm")}
          />
        </Section>
      </div>
    </>
  );
}
